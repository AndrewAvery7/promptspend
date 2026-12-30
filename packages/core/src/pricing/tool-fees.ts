/**
 * What a vendor charges each time a model searches the web, in US dollars per
 * 1,000 searches, on top of the tokens. Read by hand from the page named on
 * each line: no price feed carries these, so nothing updates them on its own.
 */
export interface SearchFee {
  vendor: string;
  perThousand: number;
  /** What else its page says that changes the bill. */
  note: string;
  url: string;
}

export const SEARCH_FEES_READ_ON = '2026-12-29';

export const SEARCH_FEES: readonly SearchFee[] = [
  {
    vendor: 'OpenAI',
    perThousand: 10,
    note: 'The results are billed as input tokens too. The older preview search costs $25 on models that do not reason.',
    url: 'https://developers.openai.com/api/docs/pricing',
  },
  {
    vendor: 'Anthropic',
    perThousand: 10,
    note: 'The results are billed as input tokens too. A failed search is free.',
    url: 'https://platform.claude.com/docs/en/about-claude/pricing',
  },
  {
    vendor: 'Google',
    perThousand: 14,
    note: 'Gemini 3 and newer. One request can make several searches and each is charged, so count searches. The first 5,000 a month are free, which is not taken off here.',
    url: 'https://aistudio.google.com/docs/pricing',
  },
  {
    vendor: 'xAI',
    perThousand: 5,
    note: 'Web search. Searching posts and profiles on X has its own prices.',
    url: 'https://docs.grok.com/developers/pricing',
  },
];
