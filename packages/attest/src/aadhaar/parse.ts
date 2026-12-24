/** Field layout of a verified Secure QR (SPEC §5.14.2 "Parse"). Only four fields leave this file. */
const DELIMITER = 0xff;

export interface AadhaarFields {
  name: string;
  dob: string;
  gender: string;
  state: string;
}

const LAYOUTS = {
  marked: { fields: 18, name: 3, dob: 4, gender: 5, state: 13 },
  v1: { fields: 16, name: 2, dob: 3, gender: 4, state: 12 },
} as const;

/** `V2` and later. A code without a marker starts with the mobile and e-mail indicator. */
export const layoutOf = (firstField: string) =>
  /^V([2-9]|[1-9]\d)$/.test(firstField) ? LAYOUTS.marked : LAYOUTS.v1;

/** `null` when the text part does not have all its fields. The photo behind it is never read. */
export function parseFields(body: Buffer): AadhaarFields | null {
  const layout = layoutOf(
    body.toString('latin1', 0, Math.min(Math.max(body.indexOf(DELIMITER), 0), 4)),
  );
  const bounds: { start: number; end: number }[] = [];
  let start = 0;
  while (bounds.length < layout.fields) {
    const end = body.indexOf(DELIMITER, start);
    if (end === -1) return null;
    bounds.push({ start, end });
    start = end + 1;
  }
  const field = (i: number) => body.toString('latin1', bounds[i]!.start, bounds[i]!.end);
  return {
    name: field(layout.name),
    dob: field(layout.dob),
    gender: field(layout.gender),
    state: field(layout.state),
  };
}
