/**
 * Reads a number the way people and spreadsheets write it, or admits it cannot.
 *
 * "1.234" is one thousand or so in Berlin and one and a bit in Boston, and a
 * bill read the wrong way round is off a thousandfold with nothing to show for
 * it. So a number is read alone only when its shape allows one meaning. When it
 * allows two, the rest of the file decides (`decimalMark`), or nobody does.
 */
export type Mark = '.' | ',';

export interface Reading {
  /** With the separators taken as thousands, when they could be either. */
  value: number;
  /** The decimal mark this number shows, when it shows one. */
  mark: Mark | null;
  /** Set when "1.234" could be either: its mark, and the value if that is the decimal one. */
  either: { mark: Mark; asDecimal: number } | null;
  /** Written "2.4E+08", which a spreadsheet does after rounding. */
  rounded: boolean;
  unit: number;
}

const UNITS: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };
const other = (mark: Mark): Mark => (mark === '.' ? ',' : '.');

/** What a cell with no usage in it says. */
export const isBlank = (text: string): boolean => /^(-|–|—|n\/?a|null|none|nan)?$/i.test(text.trim());

export function reading(text: string): Reading | null {
  const match = /^\$?\s*([\d.,'’\s]*\d)(?:e([+-]?\d{1,2}))?\s*([kmb]?)$/i.exec(text.trim());
  if (!match) return null;
  const unit = UNITS[match[3]!.toLowerCase()] ?? 1;
  const scale = unit * 10 ** Number(match[2] ?? 0);
  const rounded = match[2] !== undefined;
  let digits = match[1]!;
  // Spaces and apostrophes only ever separate thousands.
  if (/['’\s]/.test(digits)) {
    if (!/^\d{1,3}(['’\s]\d{3})+([.,]\d+)?$/.test(digits)) return null;
    digits = digits.replace(/['’\s]/g, '');
    if (/[.,]/.test(digits)) return plain(digits.slice(0, digits.search(/[.,]/)), digits.search(/[.,]/));
  }
  const done = (value: string, mark: Mark | null, either: string | null = null): Reading => ({
    value: Number(value) * scale,
    mark,
    either:
      either === null ? null : { mark: digits.includes('.') ? '.' : ',', asDecimal: Number(either) * scale },
    rounded,
    unit,
  });
  /** A whole part and what follows the decimal mark at `at`. */
  function plain(whole: string, at: number): Reading {
    return done(`${whole || '0'}.${digits.slice(at + 1)}`, digits[at] as Mark);
  }

  if (/^\d+$/.test(digits)) return done(digits, null);
  const last = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  const mark = digits[last] as Mark;
  const [before, after] = [digits.slice(0, last), digits.slice(last + 1)];
  if (/^\d*$/.test(before)) {
    // One mark. Three digits after it, and one to three before, could be thousands.
    if (after.length !== 3 || !/^[1-9]\d{0,2}$/.test(before) || rounded) return plain(before, last);
    return done(before + after, null, `${before}.${after}`);
  }
  const groups = other(mark);
  // "1.234.567,89": both marks, so the last one is the decimal.
  if (before.includes(groups) && !before.includes(mark))
    return new RegExp(`^\\d{1,3}(\\${groups}\\d{3})+$`).test(before)
      ? plain(before.replaceAll(groups, ''), last)
      : null;
  // "1.234.567", and India's "12,34,567".
  if (
    !before.includes(groups) &&
    (new RegExp(`^\\d{1,3}(\\${mark}\\d{3})+$`).test(digits) || /^\d{1,2}(,\d{2})+,\d{3}$/.test(digits))
  )
    return done(digits.replaceAll(mark, ''), groups);
  return null;
}

/** The decimal mark a file uses: null when nothing in it says, "both" when it contradicts itself. */
export function decimalMark(cells: Iterable<string>): Mark | 'both' | null {
  let found: Mark | null = null;
  for (const cell of cells) {
    if (/^\d*$/.test(cell)) continue;
    const mark = reading(cell)?.mark ?? null;
    if (mark === null) continue;
    if (found !== null && found !== mark) return 'both';
    found = mark;
  }
  return found;
}

/** The value, or NaN when its mark could mean two things and the file does not say which. */
function settled(read: Reading, file: Mark | 'both' | null, unsaid: (mark: Mark) => boolean | null): number {
  if (!read.either) return read.value;
  if (file === 'both') return NaN;
  const decimal = file === null ? unsaid(read.either.mark) : file === read.either.mark;
  if (decimal === null) return NaN;
  return decimal ? read.either.asDecimal : read.value;
}

/** A token count: whole, and never negative. NaN when that is not certain. */
export function tokenCount(read: Reading, file: Mark | 'both' | null, semicolons: boolean): number {
  const value = settled(read, file, (mark) => {
    if (read.unit > 1) return semicolons && mark === ',' ? null : mark === '.';
    // Semicolons between the columns are what a European spreadsheet writes.
    return mark === ',' || semicolons ? false : null;
  });
  // 1.1M is 1,100,000.0000000001 to a computer.
  const whole = Math.round(value);
  return Math.abs(value - whole) <= Math.max(1, value) * 1e-9 ? whole : NaN;
}

/** An amount of money, or NaN when it is not certain. */
export const amount = (read: Reading, file: Mark | 'both' | null, semicolons: boolean): number =>
  settled(read, file, (mark) => (semicolons ? null : mark === '.'));

/** One number typed into a box on this page, where "1.234" is one and a bit. */
export function readNumber(text: string): number {
  const read = reading(text);
  return read ? amount(read, null, false) : NaN;
}
