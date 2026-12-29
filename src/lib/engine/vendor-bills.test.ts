/**
 * Bills the vendors worked out themselves, reproduced by the engine.
 *
 * Each model here carries the rates printed in the vendor's own example, not
 * today's catalog, so a later price change cannot break the arithmetic check.
 * Vendors rarely publish a full worked bill; add one here when they do.
 */
import { describe, expect, it } from 'vitest';
import type { Model } from '../pricing/types';
import { conversationCost } from './cost';

const model = (pricing: Model['pricing']): Model => ({
  id: 'vendor-example',
  providerId: 'anthropic',
  displayName: 'Vendor example',
  status: 'current',
  contextWindow: 1_000_000,
  pricing,
  tokenizer: { kind: 'approx', charsPerToken: 3.5, cjkCharsPerToken: 1.5 },
  capabilities: { reasoning: true, vision: true },
  provenance: { source: 'vendor', lastVerified: '2026-12-29' },
});

/**
 * https://platform.claude.com/docs/en/about-claude/pricing, "Worked example",
 * read 2026-12-29: an hour of coding on Claude Opus 5.6, 50,000 tokens in and
 * 15,000 out. Its session-runtime line ($0.08) is for Managed Agents, which
 * this calculator does not price, so it is left out of both sides.
 */
describe('Anthropic’s worked example', () => {
  const opus = model({ input: 4, output: 20, cachedInput: 0.2 });
  const session = { systemTokens: 0, userTokens: 50_000, outputTokens: 15_000, turns: 1 };

  it('costs $0.20 in and $0.30 out', () => {
    const bill = conversationCost(opus, session);
    expect(bill.inputCost).toBeCloseTo(0.2, 9);
    expect(bill.outputCost).toBeCloseTo(0.3, 9);
    expect(bill.total).toBeCloseTo(0.58 - 0.08, 9);
  });

  it('costs $0.048 in when 40,000 of those tokens are cache reads', () => {
    const bill = conversationCost(opus, session, { cachedInputShare: 40_000 / 50_000 });
    expect(bill.inputCost).toBeCloseTo(0.04 + 0.008, 9);
    expect(bill.total).toBeCloseTo(0.428 - 0.08, 9);
  });
});
