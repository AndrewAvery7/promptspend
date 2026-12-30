/**
 * How the generated pages write a price and a date, in one place.
 *
 * The pages used to print `$0.2` beside `$0.281` in one column, and the same
 * day as `2026-12-28`, `28 Dec 2026` and `Dec 28, 2026` on three of them. Every
 * page now goes through here: at least two decimals whenever there are any, and
 * "Dec 28, 2026" for a day.
 */
import { formatDay, formatListPrice } from '../engine/format';
import type { Pricing } from '../pricing/types';

/** A rate in a sentence: `$4`, `$0.20`, `$0.0036`. The same words the API's badge prints. */
export const ratePhrase = formatListPrice;

/** The same rate in a column that has to line up: `$4.00`, `$0.20`, `$0.0036`. */
export function rateFigure(dollarsPerMillion: number): string {
  const phrase = ratePhrase(dollarsPerMillion);
  return phrase.includes('.') ? phrase : `${phrase}.00`;
}

/** An ISO day, not part of a longer number, version string or timestamp. */
const ISO_DAY = /(?<![\w./-])(20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))(?![\w/-])/g;

/** `read 2026-12-28.` as `read Dec 28, 2026.` */
export function writeDays(text: string): string {
  return text.replace(ISO_DAY, (iso) => formatDay(iso));
}

/** Elements whose words are not ours to reword: code, a vendor's quote, a script. */
const VERBATIM = new Set(['code', 'pre', 'kbd', 'samp', 'blockquote', 'q', 'script', 'style', 'textarea']);

/**
 * The same, for a page's HTML. Only text is touched, never an attribute, so an
 * `id`, a `href="#2026-12-28"` and a `<time datetime>` keep the machine form.
 */
export function writeDaysInHtml(html: string): string {
  let verbatim = 0;
  return html
    .split(/(<!--[\s\S]*?-->|<[^>]+>)/)
    .map((part) => {
      if (!part.startsWith('<')) return verbatim > 0 ? part : writeDays(part);
      const tag = /^<(\/?)([a-z][a-z0-9]*)/i.exec(part);
      if (tag && VERBATIM.has(tag[2]!.toLowerCase())) verbatim += tag[1] ? -1 : 1;
      return part;
    })
    .join('');
}

/** "Alibaba (Qwen)" as "Alibaba Qwen", for a name that goes inside brackets of its own. */
export function inBrackets(name: string): string {
  return name.replace(/\s*\(([^)]*)\)/g, ' $1');
}

/** The cheaper hours of a model priced by the time of day; null for the rest. */
export function offPeak(pricing: Pricing): { percentOff: number; multiplier: number } | null {
  const option = pricing.ratesApply
    ? pricing.rateOptions?.find((entry) => entry.applies === 'all' && entry.multiplier < 1)
    : undefined;
  return option
    ? { percentOff: Math.round((1 - option.multiplier) * 100), multiplier: option.multiplier }
    : null;
}
