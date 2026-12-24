/** Dates as Indian documents print them. */
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Calendar day in India. */
export const indiaDate = (at: Date): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);

/** `15-08-2001`, `15/08/2001` or `15-Aug-2001` → `2001-08-15`; `null` for anything else. */
export function isoDate(printed: string): string | null {
  const m = /^(\d{2})([-/])(\d{2}|[A-Za-z]{3})\2(\d{4})$/.exec(printed);
  if (!m) return null;
  const named = MONTHS.indexOf(m[3]!.toUpperCase());
  const month = named === -1 ? m[3]! : String(named + 1).padStart(2, '0');
  const iso = `${m[4]}-${month}-${m[1]}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}
