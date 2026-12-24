/** Text of an untrusted file, for the screen of the person who chose it. */
export const printable = (text: string): string =>
  text
    .replace(/[\p{C}\s]+/gu, ' ')
    .trim()
    .slice(0, 160);
