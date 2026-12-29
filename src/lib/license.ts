/**
 * The one license for PromptSpend's data, and the credit line it asks for.
 *
 * Owner decision, 2026-12-29: the price catalog, the price history, the
 * free-tier facts and the API's answers are all CC BY 4.0. The code stays MIT.
 * Until then three places said MIT and three said CC BY, so nobody could tell
 * what they had agreed to. Everything that states a license reads it from here,
 * and `license.test.ts` checks the files that cannot (Markdown, metadata).
 */
export const DATA_LICENSE = {
  name: 'CC BY 4.0',
  spdx: 'CC-BY-4.0',
  url: 'https://creativecommons.org/licenses/by/4.0/',
  /** Copy-ready, as plain text. */
  credit: 'Prices: PromptSpend (promptspend.com)',
  /** Copy-ready, for a web page. */
  creditHtml: 'Prices: <a href="https://promptspend.com">PromptSpend</a>',
} as const;

export const CODE_LICENSE = {
  name: 'MIT',
  url: 'https://github.com/AndrewAvery7/promptspend/blob/main/LICENSE',
} as const;
