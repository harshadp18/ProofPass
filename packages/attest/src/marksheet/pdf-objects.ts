/**
 * Just enough PDF syntax to read one signature dictionary (ISO 32000-1, 7.3). The bytes of a
 * certificate inside a string can look like anything, so the dictionary is parsed and not searched.
 */
export type PdfValue =
  | { type: 'name' | 'other'; text: string }
  /** `from` and `to`: the place in the file, with `<>` or `()`. */
  | { type: 'string'; bytes: Buffer; hex: boolean; from: number; to: number }
  | { type: 'array'; items: PdfValue[] }
  | { type: 'dictionary'; entries: Map<string, PdfValue>; from: number; to: number };
export type PdfDictionary = Extract<PdfValue, { type: 'dictionary' }>;

const MAX_NESTING = 20;
const SPACE = '\0\t\n\f\r ';
const END = `${SPACE}()<>[]{}/%`;
const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

/** `text` has one character per byte. Throws on anything that is not PDF syntax. */
class Reader {
  constructor(
    readonly text: string,
    public at: number,
  ) {}

  skipSpace() {
    for (; this.at < this.text.length; this.at++) {
      const c = this.text[this.at]!;
      if (c === '%')
        while (this.at < this.text.length && !'\r\n'.includes(this.text[this.at]!)) this.at++;
      else if (!SPACE.includes(c)) return;
    }
  }

  word(): string {
    const from = this.at;
    while (this.at < this.text.length && !END.includes(this.text[this.at]!)) this.at++;
    return this.text.slice(from, this.at);
  }

  value(nesting = 0): PdfValue {
    if (nesting > MAX_NESTING) throw new Error('Nested too deeply');
    this.skipSpace();
    const c = this.text[this.at];
    if (c === '/') {
      this.at++;
      return { type: 'name', text: this.word() };
    }
    if (c === '(') return this.literal();
    if (c === '[') {
      this.at++;
      const items: PdfValue[] = [];
      for (this.skipSpace(); this.text[this.at] !== ']'; this.skipSpace())
        items.push(this.value(nesting + 1));
      this.at++;
      return { type: 'array', items };
    }
    if (this.text.startsWith('<<', this.at)) return this.dictionary(nesting);
    if (c === '<') return this.hex();
    const text = this.word();
    if (!text) throw new Error('Not a value');
    return { type: 'other', text };
  }

  dictionary(nesting: number): PdfDictionary {
    const from = this.at;
    this.at += 2;
    const entries = new Map<string, PdfValue>();
    let key: string | null = null;
    for (this.skipSpace(); !this.text.startsWith('>>', this.at); this.skipSpace()) {
      const value = this.value(nesting + 1);
      // `12 0 R` is three words, so only a name can start the next entry.
      if (key === null) {
        if (value.type === 'name') key = value.text;
        else if (value.type !== 'other') throw new Error('Not a key');
      } else {
        // The first value counts; a key that is there twice makes the file unclear.
        if (entries.has(key)) throw new Error('Key given twice');
        entries.set(key, value);
        key = null;
      }
    }
    this.at += 2;
    return { type: 'dictionary', entries, from, to: this.at };
  }

  hex(): PdfValue {
    const from = this.at;
    const end = this.text.indexOf('>', from);
    const digits = end < 0 ? '' : this.text.slice(from + 1, end).replace(/[\0\t\n\f\r ]/g, '');
    if (end < 0 || /[^0-9A-Fa-f]/.test(digits)) throw new Error('Not a hex string');
    this.at = end + 1;
    const bytes = Buffer.from(digits.length % 2 ? `${digits}0` : digits, 'hex');
    return { type: 'string', bytes, hex: true, from, to: this.at };
  }

  literal(): PdfValue {
    const from = this.at++;
    const parts: string[] = [];
    for (let open = 1; ; this.at++) {
      const c = this.text[this.at];
      if (c === undefined) throw new Error('The string has no end');
      if (c === '\\') {
        const next = this.text[++this.at] ?? '';
        const octal = /^[0-7]{1,3}/.exec(this.text.slice(this.at, this.at + 3))?.[0];
        if (octal) {
          parts.push(String.fromCharCode(parseInt(octal, 8) & 0xff));
          this.at += octal.length - 1;
        } else if (next === '\r' || next === '\n') {
          // The line goes on.
          if (next === '\r' && this.text[this.at + 1] === '\n') this.at++;
        } else parts.push(ESCAPES[next] ?? next);
        continue;
      }
      if (c === '\r') {
        // Every end of a line is read as one line feed.
        if (this.text[this.at + 1] === '\n') this.at++;
        parts.push('\n');
        continue;
      }
      if (c === '(') open++;
      if (c === ')' && --open === 0) break;
      parts.push(c);
    }
    this.at++;
    const bytes = Buffer.from(parts.join(''), 'latin1');
    return { type: 'string', bytes, hex: false, from, to: this.at };
  }
}

/** The innermost dictionary around `position`; the search starts at the objects in front of it. */
export function dictionaryAround(text: string, position: number): PdfDictionary | null {
  const inner = (value: PdfValue): PdfDictionary | null => {
    if (value.type === 'array')
      return value.items.reduce<PdfDictionary | null>((found, v) => found ?? inner(v), null);
    if (value.type !== 'dictionary' || position < value.from || position >= value.to) return null;
    for (const v of value.entries.values()) {
      const found = inner(v);
      if (found) return found;
    }
    return value;
  };
  for (let from = position, tries = 0; tries < 50; tries++) {
    from = text.lastIndexOf('obj', from - 1);
    if (from < 0) return null;
    try {
      const found = inner(new Reader(text, from + 3).value());
      if (found) return found;
    } catch {
      // Not the start of an object: these letters can also be inside a string.
    }
  }
  return null;
}

/** `D:20260601113000+05'30'` → the moment; `null` for anything else. */
export function pdfDate(value: PdfValue | undefined): Date | null {
  if (value?.type !== 'string') return null;
  const m =
    /^(?:D:)?(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:(Z)|([+-])(\d{2})'?(\d{2})?)?/.exec(
      value.bytes.toString('latin1'),
    );
  if (!m) return null;
  const [, year, month, day, hour, minute, second = '00', , sign, h = '00', min = '00'] = m;
  const zone = sign ? `${sign}${h}:${min}` : 'Z';
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${zone}`);
  return Number.isNaN(date.getTime()) ? null : date;
}
