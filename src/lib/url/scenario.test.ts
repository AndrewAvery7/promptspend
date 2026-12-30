import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIO, clampField, decodeScenario, encodeScenario } from './scenario';

describe('encode/decode', () => {
  it('round-trips a scenario without loss', () => {
    const scenario = {
      ...DEFAULT_SCENARIO,
      modelIds: ['claude-sonnet-5', 'gpt-5.4'],
      systemTokens: 1200,
      turns: 9,
      revenuePerUserPerMonth: 24.5,
    };
    expect(decodeScenario(encodeScenario(scenario))).toEqual(scenario);
  });

  it('accepts a query string with or without the leading question mark', () => {
    const encoded = encodeScenario({ ...DEFAULT_SCENARIO, turns: 11 });
    expect(decodeScenario(`?${encoded}`).turns).toBe(11);
    expect(decodeScenario(encoded).turns).toBe(11);
  });

  it('falls back to defaults for anything missing', () => {
    expect(decodeScenario('')).toEqual(DEFAULT_SCENARIO);
  });

  it('never lets a hand-edited URL produce nonsense numbers', () => {
    const decoded = decodeScenario('sys=-999&t=9999&cpd=abc&mau=0&cache=7');
    expect(decoded.systemTokens).toBe(0);
    expect(decoded.turns).toBe(200);
    expect(decoded.conversationsPerDay).toBe(DEFAULT_SCENARIO.conversationsPerDay);
    expect(decoded.monthlyActiveUsers).toBe(1);
    expect(decoded.cachedInputShare).toBe(1);
  });

  it('caps the model list at the comparison limit', () => {
    const decoded = decodeScenario('m=a,b,c,d,e,f');
    expect(decoded.modelIds).toEqual(['a', 'b', 'c', 'd']);
  });

  it('drops model ids that could not have come from the catalog', () => {
    const decoded = decodeScenario('m=good-id,<script>,also.good');
    expect(decoded.modelIds).toEqual(['good-id', 'also.good']);
  });

  it('keeps pasted prompt text out of the URL entirely', () => {
    // Only derived counts travel: prompts are often proprietary and URLs leak.
    const encoded = encodeScenario({ ...DEFAULT_SCENARIO, systemTokens: 1234 });
    expect(encoded).not.toMatch(/text|prompt|paste/i);
    expect(encoded).toMatch(/sys=1234/);
  });

  it('omits optional parameters at their defaults to keep links short', () => {
    const encoded = encodeScenario(DEFAULT_SCENARIO);
    expect(encoded).not.toMatch(/rsn=/);
    expect(encoded).not.toMatch(/batch=/);
  });
});

describe('caching answers and timing', () => {
  const set = {
    ...DEFAULT_SCENARIO,
    modelIds: ['claude-sonnet-5'],
    cacheReuse: 'both' as const,
    longCache: true,
    backgroundHours: 8,
    offPeakShare: 0.79,
    retryRate: 0.05,
    daysPerMonth: 22,
  };

  it('round-trips every one of them, and leaves them out of a link that uses none', () => {
    expect(decodeScenario(encodeScenario(set))).toEqual(set);
    expect(encodeScenario(DEFAULT_SCENARIO)).not.toMatch(/reuse|hold|wait|offpeak|retry|days/);
  });

  // The phone app of an earlier release reads `cache` and has never heard of `reuse`.
  it('gives an older reader the nearest hit rate, and this one the exact answer', () => {
    const query = new URLSearchParams(encodeScenario(set));
    expect(Number(query.get('cache'))).toBeGreaterThan(0.5);
    expect(decodeScenario(query.toString()).cachedInputShare).toBe(0);
    query.delete('reuse');
    expect(decodeScenario(query.toString())).toMatchObject({ cacheReuse: 'none' });
    expect(decodeScenario(query.toString()).cachedInputShare).toBeGreaterThan(0.5);
  });

  it('ignores answers it does not know and holds the numbers in range', () => {
    expect(decodeScenario('reuse=everything&wait=5&days=99&retry=7&offpeak=-1')).toMatchObject({
      cacheReuse: 'none',
      backgroundHours: 0,
      daysPerMonth: 31,
      retryRate: 1,
      offPeakShare: 0,
    });
  });
});

describe('pasted fields', () => {
  it('records which counts came from text, and round-trips the marker', () => {
    // Without this the shared link restored slider mode at whatever the slider
    // last said, while claiming to restore the estimate on screen.
    const scenario = { ...DEFAULT_SCENARIO, systemTokens: 94, pastedFields: ['system' as const] };
    const encoded = encodeScenario(scenario);
    expect(encoded).toMatch(/px=system/);
    expect(encoded).toMatch(/sys=94/);

    const decoded = decodeScenario(`?${encoded}`);
    expect(decoded.pastedFields).toEqual(['system']);
    expect(decoded.systemTokens).toBe(94);
  });

  it('still never puts the prompt itself in the URL', () => {
    const encoded = encodeScenario({
      ...DEFAULT_SCENARIO,
      systemTokens: 94,
      pastedFields: ['system', 'user'],
    });
    expect(encoded).not.toMatch(/text|prompt|paste/i);
    expect(encoded).toMatch(/px=system%2Cuser/);
  });

  it('ignores field names it does not recognize', () => {
    expect(decodeScenario('?px=system,../etc/passwd,user').pastedFields).toEqual(['system', 'user']);
    expect(decodeScenario('?px=').pastedFields).toEqual([]);
  });

  it('defaults to no pasted fields', () => {
    expect(DEFAULT_SCENARIO.pastedFields).toEqual([]);
    expect(decodeScenario('?sys=100').pastedFields).toEqual([]);
  });
});

describe('defaults', () => {
  it('assumes no caching, so a first-time visitor sees no unrequested discount', () => {
    expect(DEFAULT_SCENARIO.cachedInputShare).toBe(0);
    expect(encodeScenario(DEFAULT_SCENARIO)).toMatch(/cache=0\.00/);
  });
});

describe('clampField', () => {
  it('holds every field inside its documented range', () => {
    expect(clampField('turns', 0)).toBe(1);
    expect(clampField('turns', 10_000)).toBe(200);
    expect(clampField('cachedInputShare', 1.5)).toBe(1);
    expect(clampField('cachedInputShare', -0.5)).toBe(0);
  });

  it('substitutes the default for values that are not numbers at all', () => {
    expect(clampField('systemTokens', Number.NaN)).toBe(DEFAULT_SCENARIO.systemTokens);
  });
});
