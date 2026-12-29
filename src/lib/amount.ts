/**
 * Reading an amount somebody typed.
 *
 * People type "5,000", "$12" and "200k", and they type them one character at a
 * time, so a half-finished entry is a normal state rather than an error. This
 * says what the text means and nothing else; `NumberBox` decides what to do.
 */
export type TypedAmount = { kind: 'number'; value: number } | { kind: 'empty' } | { kind: 'unreadable' };

const SUFFIX = { k: 1_000, m: 1_000_000 } as const;

export function readAmount(text: string): TypedAmount {
  const compact = text.replace(/[\s$%]/g, '');
  if (compact === '') return { kind: 'empty' };
  // Commas only where thousands separators go. "1,5" is one and a half to half
  // the world and a slip to the rest, so it is asked about, not guessed at.
  const plain = /^-?\d{1,3}(,\d{3})+(\.\d*)?[km]?$/i.test(compact) ? compact.replaceAll(',', '') : compact;
  const match = /^(-?(?:\d+\.?\d*|\.\d+))([km])?$/i.exec(plain);
  if (!match) return { kind: 'unreadable' };
  const suffix = match[2]?.toLowerCase() as keyof typeof SUFFIX | undefined;
  // Rounded to a millionth so "1.1k" is 1100 and not 1100.0000000000002.
  const value = Number((Number(match[1]) * (suffix ? SUFFIX[suffix] : 1)).toFixed(6));
  return Number.isFinite(value) ? { kind: 'number', value } : { kind: 'unreadable' };
}

/** An amount as a number box shows it: "1,275", "0.5". */
export function showAmount(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 6 });
}

/**
 * Hold a typed amount to a box's limits, and say so whenever that changed it.
 * A number quietly swapped for another is the fault this exists to prevent.
 */
export function fitAmount(
  typed: number,
  { min, max, whole }: { min: number; max: number; whole: boolean },
): { value: number; message: string } {
  if (typed < min) {
    return { value: min, message: `Enter at least ${showAmount(min)}. Costs use ${showAmount(min)}.` };
  }
  if (typed > max) {
    return {
      value: max,
      message: `The most this takes is ${showAmount(max)}. Costs use ${showAmount(max)}.`,
    };
  }
  const value = whole ? Math.round(typed) : typed;
  return { value, message: value === typed ? '' : `Whole numbers only. Costs use ${showAmount(value)}.` };
}
