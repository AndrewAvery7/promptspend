/**
 * Changes in the price history whose kind a person settled, because the catalog
 * alone cannot say it.
 *
 * `rowsForStep` tells our own corrections from the vendor's repricing by two
 * rules: the source moved, or a promotion was re-recorded and nobody's price
 * moved. Neither can see a community price list putting its own mistake right:
 * the source is the same before and after, and the number moves as it would for
 * a real price change. And a vendor's change can land in the same commit as a
 * new source. Those are listed here, each with the vendor page that settles it.
 *
 * Nothing is rewritten. The dates, commits and values stay as published; only
 * the `change` column says whose move it was. Add an entry only after reading
 * the vendor's page. It works in both directions: `price` marks a vendor's
 * change that a rule took for ours.
 */
export interface HistoryRuling {
  /** Full SHA of the commit that published the change. */
  commit: string;
  modelId: string;
  change: 'price' | 'correction';
  why: string;
  /** The vendor's page that settles it, and the day it was read. */
  evidence: string;
  readOn: string;
}

const XAI_RETIREMENT = {
  commit: 'd93d0b6d449d2adcd9fb0d4388ad9f33ebd11bdc',
  change: 'correction',
  why:
    'xAI has billed this retired model at the Grok 4.3 rate, $1.25 / $2.50, since May 15, 2026, before tracking ' +
    'began. The price list we read caught up on August 30.',
  evidence: 'https://docs.x.ai/developers/migration/may-15-retirement',
  readOn: '2026-12-29',
} as const;

const MISTRAL_LAUNCH_END = {
  commit: '0a9a755eee40f349d13d3dcea4ef96fad4a03373',
  change: 'price',
  why:
    'Mistral sold the model at half price for two weeks from October 6, 2026. The discount ran out and the price ' +
    'doubled. We moved to the model page as our source in the same commit, which made it look like our correction.',
  evidence: 'https://docs.mistral.ai/resources/release-notes/2026-10-06-mistral-large-4-public-preview',
  readOn: '2026-12-29',
} as const;

export const HISTORY_RULINGS: readonly HistoryRuling[] = [
  { ...XAI_RETIREMENT, modelId: 'xai-grok-3' },
  { ...XAI_RETIREMENT, modelId: 'xai-grok-4' },
  { ...XAI_RETIREMENT, modelId: 'xai-grok-4-1-fast' },
  {
    commit: '6c9fc7ba9eba8e2b4e85513c376a63dc12e972cb',
    modelId: 'amazon.nova-2-pro-preview-20251202-v1-0',
    change: 'correction',
    why:
      "The old figures are Amazon's Priority tier ($2.1875 / $17.50) and the new ones its Standard tier " +
      '($1.25 / $10.00). The price list we read moved from one to the other; Amazon lists both.',
    evidence: 'https://aws.amazon.com/nova/pricing/',
    readOn: '2026-12-29',
  },
  { ...MISTRAL_LAUNCH_END, modelId: 'mistral-mistral-large-4' },
  { ...MISTRAL_LAUNCH_END, modelId: 'mistral-mistral-large-4-0' },
];
