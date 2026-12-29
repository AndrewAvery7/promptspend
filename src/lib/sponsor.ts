/**
 * The one sponsor slot PromptSpend could ever show, built and switched off.
 *
 * `docs/SPONSORS.md` is the policy; this module is the part of it a machine can
 * hold. There is no sponsor, `SPONSOR` is null, and no page calls
 * `sponsorSlot`, so nothing here reaches a visitor. Turning it on is a decision
 * for the owner, and `sponsor.test.ts` fails until the site stops saying "no
 * ads" in the same change.
 */
export interface Sponsor {
  name: string;
  /** One plain sentence, in our words. */
  line: string;
  /** Where the link goes. */
  url: string;
  /** A picture PromptSpend hosts itself, from the site root: `/sponsors/acme.png`. */
  image?: string;
  /** First and last day shown, YYYY-MM-DD. */
  from: string;
  until: string;
}

export const SPONSOR: Sponsor | null = null;

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./, '');

/** Every way a sponsor would break the policy, in words. Empty means none found. */
export function sponsorProblems(
  sponsor: Sponsor,
  listed: readonly { name: string; pricingUrl: string }[],
): string[] {
  const problems: string[] = [];
  const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
  const host = hostOf(sponsor.url);
  if (!sponsor.url.startsWith('https://')) problems.push('The link must use https.');
  if (listed.some((vendor) => same(vendor.name, sponsor.name) || hostOf(vendor.pricingUrl) === host)) {
    problems.push('A company whose prices are listed here may not sponsor.');
  }
  if (sponsor.image !== undefined && !/^\/sponsors\/[\w-]+\.(png|webp|svg)$/.test(sponsor.image)) {
    problems.push('The picture must be hosted by PromptSpend, under /sponsors/.');
  }
  if (sponsor.until < sponsor.from) problems.push('The last day is before the first.');
  return problems;
}

/** The slot's HTML on a day, or nothing outside the sponsor's dates. */
export function sponsorSlot(sponsor: Sponsor | null, today: string): string {
  if (!sponsor || today < sponsor.from || today > sponsor.until) return '';
  const picture = sponsor.image ? `<img src="${escape(sponsor.image)}" alt="" loading="lazy" /> ` : '';
  return `<aside class="sponsor" aria-label="Sponsor"><p><strong>Sponsor</strong> ${picture}<a href="${escape(sponsor.url)}" rel="sponsored noopener">${escape(sponsor.name)}</a>: ${escape(sponsor.line)} <a href="/sponsorship/">How sponsorship works</a></p></aside>`;
}
