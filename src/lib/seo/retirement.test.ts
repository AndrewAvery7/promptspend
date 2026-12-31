import { describe, expect, it } from 'vitest';
import { retirementSentence, retirementStatus } from './retirement';

describe('how a page says a model is going, or gone', () => {
  it('speaks of a shutdown that has not happened yet as one to come', () => {
    expect(retirementSentence('2027-03-15', '2026-12-31')).toBe(
      'Being retired by its vendor: shuts down on 2027-03-15. Its prices apply until then.',
    );
    expect(retirementSentence('2027-03-15', '2027-03-15')).toContain('shuts down on');
    expect(retirementStatus('2027-03-15', '2026-12-31')).toBe('Being retired by its vendor');
  });

  it('speaks of a past one as done, and of an unknown date not at all', () => {
    expect(retirementSentence('2027-03-15', '2027-03-16')).toBe(
      'Retired by its vendor: shut down on 2027-03-15. Its prices are kept for reference.',
    );
    expect(retirementStatus('2026-06-30', '2026-12-31')).toBe('Retired by its vendor');
    expect(retirementSentence(undefined, '2026-12-31')).not.toMatch(/shut/);
  });
});
