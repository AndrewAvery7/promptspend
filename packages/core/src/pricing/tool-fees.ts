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
    note: 'The results are billed as input tokens too.',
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
    note: 'Gemini 3 and newer. The first 5,000 a month are free, and one request can search more than once.',
    url: 'https://ai.google.dev/gemini-api/docs/pricing',
  },
  {
    vendor: 'xAI',
    perThousand: 5,
    note: 'Web search. Searching posts and profiles on X has its own prices.',
    url: 'https://docs.x.ai/developers/pricing',
  },
];
