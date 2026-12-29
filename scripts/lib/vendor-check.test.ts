import { describe, expect, it } from 'vitest';
import type { Model } from '../../src/lib/pricing/types';
import type { Override } from './normalize';
import {
  applyConfirmations,
  buildChatCompletionRequest,
  buildExtractionPrompt,
  buildReport,
  CHAT_COMPLETION_MAX_TOKENS,
  chatCompletionText,
  checkableRows,
  EXTRACTION_JSON_EXAMPLE,
  EXTRACTION_SYSTEM_PROMPT,
  parseJsonReply,
  compareGroup,
  compareRate,
  groupByPage,
  hasHollowTable,
  markdownTwinUrl,
  htmlToText,
  isFreshReport,
  listedAs,
  parsePageExtraction,
  unreadPage,
  VENDOR_CHECK_SCHEMA_VERSION,
  type Checkable,
  type PageRate,
} from './vendor-check';

const ASOF = new Date('2026-09-05T11:00:00.000Z');
const URL_A = 'https://platform.claude.com/docs/en/about-claude/pricing';
const URL_B = 'https://ai.google.dev/gemini-api/docs/pricing';

const full: Override = {
  id: 'claude-opus-5',
  displayName: 'Claude Opus 5',
  vendorVerified: true,
  lastVerified: '2026-08-03',
  verifiedUrl: URL_A,
  pricing: { input: 5, output: 25, cachedInput: 0.5 },
};
const provenanceOnly: Override = {
  id: 'claude-opus-4-7',
  vendorVerified: true,
  lastVerified: '2026-08-03',
  verifiedUrl: URL_A,
};
const promo: Override = {
  id: 'gemini-gemini-3.6-flash',
  displayName: 'Gemini 3.6 Flash',
  vendorVerified: true,
  lastVerified: '2026-08-16',
  verifiedUrl: URL_B,
  pricing: {
    input: 1.5,
    output: 7.5,
    cachedInput: 0.15,
    intro: { input: 0.75, output: 3.75, until: '2026-12-31' },
  },
};
const nameOnly: Override = { id: 'gpt-5', displayName: 'GPT-5' };
const unverified: Override = { id: 'o3', verifiedUrl: URL_A, pricing: { input: 2, output: 8 } };

const published = new Map<string, Model['pricing']>([
  ['claude-opus-4-7', { input: 5, output: 25, cachedInput: 0.5 }],
  ['gpt-5', { input: 1.25, output: 10 }],
]);

function row(override: Override, pricing?: Model['pricing']): Checkable {
  return { override, url: override.verifiedUrl!, pricing: pricing ?? (override.pricing as Model['pricing']) };
}

describe('checkableRows and groupByPage', () => {
  it('keeps hand-verified rows and takes a provenance-only row’s figure from the catalog', () => {
    const rows = checkableRows([full, provenanceOnly, promo, nameOnly, unverified], published);
    expect(rows.map((r) => r.override.id)).toEqual([
      'claude-opus-5',
      'claude-opus-4-7',
      'gemini-gemini-3.6-flash',
    ]);
    expect(rows[1]!.pricing).toEqual({ input: 5, output: 25, cachedInput: 0.5 });
  });

  it('skips a row its vendor has retired', () => {
    expect(checkableRows([{ ...full, status: 'deprecated' }], published)).toEqual([]);
  });

  it('skips a provenance-only row the catalog has not published yet', () => {
    expect(checkableRows([provenanceOnly], new Map())).toEqual([]);
  });

  it('reads each page once, however many rows cite it', () => {
    const pages = groupByPage(checkableRows([full, provenanceOnly, promo], published));
    expect([...pages.keys()]).toEqual([URL_A, URL_B]);
    expect(pages.get(URL_A)!.map((r) => r.override.id)).toEqual(['claude-opus-5', 'claude-opus-4-7']);
  });
});

describe('buildExtractionPrompt', () => {
  it('names the rows to find and never the figures on record', () => {
    const prompt = buildExtractionPrompt(
      URL_A,
      [row(full), row(provenanceOnly, published.get('claude-opus-4-7'))],
      'BODY',
    );
    expect(prompt).toContain('- claude-opus-5 — Claude Opus 5\n');
    expect(prompt).toContain('- claude-opus-4-7\n');
    expect(prompt).toContain('<<<PAGE\nBODY\nPAGE>>>');
    expect(prompt).not.toMatch(/\$?\b25\b/);
  });

  it('tells the reader the vendor’s own name for a prefixed catalog id', () => {
    const qwen: Override = {
      id: 'dashscope-qwen3.7-max',
      displayName: 'Qwen 3.7 Max',
      vendorVerified: true,
      lastVerified: '2026-08-26',
      verifiedUrl: 'https://www.alibabacloud.com/help/en/model-studio/model-pricing',
    };
    const rows = checkableRows(
      [qwen, full],
      new Map([[qwen.id, { input: 1.2, output: 6 }]]),
      new Map([
        [qwen.id, 'dashscope'],
        [full.id, 'anthropic'],
      ]),
    );
    expect(listedAs(rows[0]!)).toBe('qwen3.7-max');
    // No prefix to strip: Anthropic ids never carried one.
    expect(listedAs(rows[1]!)).toBeUndefined();
    // What the verifier wrote down beats any derivation: the page prices a
    // dated build, and that is the line the row was read from.
    const dated = { ...rows[0]!, override: { ...qwen, verifiedAs: 'grok-4-0709' } };
    expect(listedAs(dated)).toBe('grok-4-0709');
    const prompt = buildExtractionPrompt(qwen.verifiedUrl!, rows, 'BODY');
    expect(prompt).toContain('- dashscope-qwen3.7-max — Qwen 3.7 Max (listed as "qwen3.7-max")');
    expect(prompt).toContain('- claude-opus-5 — Claude Opus 5\n');
  });

  it('passes on where to read when one page prices the same model more than once', () => {
    const qwen: Override = {
      id: 'dashscope-qwen3.7-max',
      displayName: 'Qwen 3.7 Max',
      vendorVerified: true,
      lastVerified: '2026-09-16',
      verifiedUrl: 'https://www.alibabacloud.com/help/en/model-studio/model-pricing',
      verifyHint: 'Read the Singapore (International) table only.',
    };
    const rows = checkableRows(
      [qwen],
      new Map([[qwen.id, { input: 2.5, output: 7.5 }]]),
      new Map([[qwen.id, 'dashscope']]),
    );
    const prompt = buildExtractionPrompt(qwen.verifiedUrl!, rows, 'BODY');
    expect(prompt).toContain(
      '- dashscope-qwen3.7-max — Qwen 3.7 Max (listed as "qwen3.7-max") — where to look: Read the Singapore (International) table only.',
    );
    // A hint says where, never what: the figure on record still must not leak.
    expect(prompt).not.toMatch(/2\.5|7\.5/);
  });
});

describe('parsePageExtraction', () => {
  it('keeps well-formed entries and drops the rest', () => {
    const parsed = parsePageExtraction({
      models: [
        {
          id: 'a',
          found: true,
          input: 1,
          output: 2,
          cachedInput: 0.1,
          note: 'ok',
          promo: { input: 0.5, output: 1, until: '2026-12-31' },
        },
        { id: 'b', found: false, note: '' },
        { id: 'c', found: true, input: '1', promo: { input: 1 } },
        { found: true },
        null,
        'junk',
      ],
    });
    expect(parsed.models).toEqual([
      {
        id: 'a',
        found: true,
        input: 1,
        output: 2,
        cachedInput: 0.1,
        note: 'ok',
        promo: { input: 0.5, output: 1, until: '2026-12-31' },
      },
      { id: 'b', found: false },
      { id: 'c', found: true },
    ]);
  });

  it('refuses a payload with no models array', () => {
    expect(() => parsePageExtraction({})).toThrow(/models array/);
    expect(() => parsePageExtraction(null)).toThrow(/models array/);
  });
});

describe('compareRate', () => {
  const opus = row(full);
  const flash = row(promo);

  it('confirms when the page agrees, within rounding', () => {
    const item = compareRate(
      opus,
      { id: 'claude-opus-5', found: true, input: 5.0, output: 25.1, cachedInput: 0.5 },
      ASOF,
    );
    expect(item.status).toBe('confirmed');
    expect(item.detail).toContain('$5/$25.1');
    expect(item.detail).toContain('cached $0.5');
  });

  it('flags a standard rate that moved', () => {
    const item = compareRate(opus, { id: 'claude-opus-5', found: true, input: 6, output: 25 }, ASOF);
    expect(item.status).toBe('mismatch');
    expect(item.detail).toBe('page lists $6/$25 vs recorded $5/$25');
  });

  it('flags a cached rate that moved even when the base rate agrees', () => {
    const item = compareRate(
      opus,
      { id: 'claude-opus-5', found: true, input: 5, output: 25, cachedInput: 1 },
      ASOF,
    );
    expect(item.status).toBe('mismatch');
    expect(item.detail).toBe('cached input $1 vs recorded $0.5');
  });

  it('flags a promotion the record does not carry', () => {
    const item = compareRate(
      opus,
      {
        id: 'claude-opus-5',
        found: true,
        input: 5,
        output: 25,
        promo: { input: 4, output: 20, until: '2026-10-01' },
      },
      ASOF,
    );
    expect(item.status).toBe('mismatch');
    expect(item.detail).toBe('page lists a promotional rate $4/$20 until 2026-10-01 that is not recorded');
  });

  describe('an open-ended promotion (no end date, so no intro block)', () => {
    const mercury = row({
      id: 'inception-mercury-3',
      vendorVerified: true,
      lastVerified: '2026-12-03',
      verifiedUrl: URL_A,
      pricing: { input: 0.2, output: 0.7, cachedInput: 0.02 },
      openPromo: { input: 0.1, output: 0.35, cachedInput: 0.01 },
    });
    const page = { id: 'inception-mercury-3', found: true, input: 0.2, output: 0.7, cachedInput: 0.02 };

    it('confirms when the page prints the standard rate and the recorded promotion', () => {
      const item = compareRate(mercury, { ...page, promo: { input: 0.1, output: 0.35 } }, ASOF);
      expect(item.status).toBe('confirmed');
      expect(item.detail).toBe('page lists $0.2/$0.7 (cached $0.02)');
    });

    it('confirms when the page prints only the recorded promotion', () => {
      const item = compareRate(
        mercury,
        { id: 'inception-mercury-3', found: true, promo: { input: 0.1, output: 0.35 } },
        ASOF,
      );
      expect(item.status).toBe('confirmed');
      expect(item.detail).toContain('only the open-ended promotional rate $0.1/$0.35');
    });

    it('flags a promotion that changed', () => {
      const item = compareRate(mercury, { ...page, promo: { input: 0.14, output: 0.49 } }, ASOF);
      expect(item.status).toBe('mismatch');
      expect(item.detail).toBe('promotional rate $0.14/$0.49 vs recorded open-ended promotion $0.1/$0.35');
    });

    it('flags the day the promotion gains an end date, so it becomes an intro block', () => {
      const item = compareRate(
        mercury,
        { ...page, promo: { input: 0.1, output: 0.35, until: '2026-12-31' } },
        ASOF,
      );
      expect(item.status).toBe('mismatch');
      expect(item.detail).toContain('now ends 2026-12-31: record it as an intro block');
    });

    it('flags the promotion disappearing from the page', () => {
      const item = compareRate(mercury, page, ASOF);
      expect(item.status).toBe('mismatch');
      expect(item.detail).toBe('page no longer shows the open-ended promotion $0.1/$0.35 recorded');
    });

    it('still flags a standard rate that moved', () => {
      const item = compareRate(mercury, { ...page, input: 0.25, promo: { input: 0.1, output: 0.35 } }, ASOF);
      expect(item.status).toBe('mismatch');
      expect(item.detail).toBe('page lists $0.25/$0.7 vs recorded $0.2/$0.7');
    });
  });

  it('ignores a promotion the page still prints after its last day', () => {
    const item = compareRate(
      opus,
      {
        id: 'claude-opus-5',
        found: true,
        input: 5,
        output: 25,
        promo: { input: 4, output: 20, until: '2026-09-04' },
      },
      ASOF,
    );
    expect(item.status).toBe('confirmed');
  });

  it('still flags a promotion whose last day is the reading date', () => {
    const item = compareRate(
      opus,
      {
        id: 'claude-opus-5',
        found: true,
        input: 5,
        output: 25,
        promo: { input: 4, output: 20, until: '2026-09-05' },
      },
      ASOF,
    );
    expect(item.status).toBe('mismatch');
  });

  it('leaves the date alone when the model is not on the page', () => {
    expect(
      compareRate(opus, { id: 'claude-opus-5', found: false, note: 'only Opus 5.1 listed' }, ASOF),
    ).toMatchObject({
      status: 'unconfirmed',
      detail: 'not priced on the page (only Opus 5.1 listed)',
    });
    expect(compareRate(opus, undefined, ASOF).status).toBe('unconfirmed');
    expect(compareRate(opus, { id: 'claude-opus-5', found: true }, ASOF)).toMatchObject({
      status: 'unconfirmed',
      detail: 'listed, but no price could be read',
    });
  });

  describe('while an intro rate is in force', () => {
    it('confirms when the page shows both the promotion and the standard rate', () => {
      const item = compareRate(
        flash,
        {
          id: promo.id,
          found: true,
          input: 1.5,
          output: 7.5,
          cachedInput: 0.15,
          promo: { input: 0.75, output: 3.75 },
        },
        ASOF,
      );
      expect(item.status).toBe('confirmed');
    });

    it('confirms the rate in force from a page that prints only the promotion, and says what it could not see', () => {
      const viaPromo = compareRate(
        flash,
        { id: promo.id, found: true, promo: { input: 0.75, output: 3.75 } },
        ASOF,
      );
      expect(viaPromo.status).toBe('confirmed');
      expect(viaPromo.detail).toBe(
        'page shows only the promotional rate $0.75/$3.75 until 2026-12-31, which agrees; the standard rate $1.5/$7.5 is not printed and stays unverified until the window closes',
      );

      const viaStandard = compareRate(flash, { id: promo.id, found: true, input: 0.75, output: 3.75 }, ASOF);
      expect(viaStandard.status).toBe('confirmed');
      expect(viaStandard.detail).toContain('page shows only the promotional rate');

      // A reader that copies the one printed figure into both slots has still
      // seen one figure — this is what GPT-5.6 Sol's page produced on the
      // first live run, and it was reported as a disagreement.
      const doubled = compareRate(
        flash,
        { id: promo.id, found: true, input: 0.75, output: 3.75, promo: { input: 0.75, output: 3.75 } },
        ASOF,
      );
      expect(doubled.status).toBe('confirmed');
      expect(doubled.detail).toContain('only the promotional rate');
    });

    it('still flags a promotion-only page whose figure does not match the intro', () => {
      const item = compareRate(
        flash,
        { id: promo.id, found: true, promo: { input: 0.5, output: 3.75 } },
        ASOF,
      );
      expect(item.status).toBe('mismatch');
      expect(item.detail).toBe('promotional rate $0.5/$3.75 vs recorded intro $0.75/$3.75 until 2026-12-31');
    });

    it('flags a promotion the page has withdrawn early', () => {
      const item = compareRate(flash, { id: promo.id, found: true, input: 1.5, output: 7.5 }, ASOF);
      expect(item.status).toBe('mismatch');
      expect(item.detail).toBe(
        'page no longer shows the promotional rate $0.75/$3.75 recorded until 2026-12-31',
      );
    });

    it('flags a promotion whose figures moved, and a standard rate that moved beside it', () => {
      const moved = compareRate(
        flash,
        { id: promo.id, found: true, input: 2, output: 7.5, promo: { input: 0.5, output: 3.75 } },
        ASOF,
      );
      expect(moved.status).toBe('mismatch');
      expect(moved.detail).toContain(
        'promotional rate $0.5/$3.75 vs recorded intro $0.75/$3.75 until 2026-12-31',
      );
      expect(moved.detail).toContain('standard rate $2/$7.5 vs recorded $1.5/$7.5');

      const neither = compareRate(flash, { id: promo.id, found: true, input: 2, output: 9 }, ASOF);
      expect(neither.status).toBe('mismatch');
      expect(neither.detail).toBe(
        'page lists $2/$9 vs recorded $1.5/$7.5 (intro $0.75/$3.75 until 2026-12-31)',
      );
    });

    it('compares a promotional cached rate when both sides publish one', () => {
      const withCache = row({
        ...promo,
        pricing: {
          ...promo.pricing!,
          intro: { input: 0.75, output: 3.75, cachedInput: 0.075, until: '2026-12-31' },
        },
      });
      const item = compareRate(
        withCache,
        {
          id: promo.id,
          found: true,
          input: 1.5,
          output: 7.5,
          promo: { input: 0.75, output: 3.75, cachedInput: 0.1 },
        },
        ASOF,
      );
      expect(item.status).toBe('mismatch');
      expect(item.detail).toBe('promotional cached input $0.1 vs recorded $0.075');
    });
  });

  it('treats an expired intro as if it were not there', () => {
    const after = new Date('2027-01-15T00:00:00.000Z');
    expect(compareRate(flash, { id: promo.id, found: true, input: 1.5, output: 7.5 }, after).status).toBe(
      'confirmed',
    );
    expect(compareRate(flash, { id: promo.id, found: true, input: 0.75, output: 3.75 }, after).status).toBe(
      'mismatch',
    );
  });
});

describe('compareGroup and unreadPage', () => {
  const rows = [row(full), row(provenanceOnly, published.get('claude-opus-4-7'))];

  it('matches page entries to rows by id and reports the ones the page omitted', () => {
    const rates: PageRate[] = [{ id: 'claude-opus-5', found: true, input: 5, output: 25 }];
    const items = compareGroup(rows, { models: rates }, ASOF, 'Claude Opus 5 | $5 | $25 |');
    expect(items.map((i) => [i.id, i.status])).toEqual([
      ['claude-opus-5', 'confirmed'],
      ['claude-opus-4-7', 'unconfirmed'],
    ]);
  });

  it('takes nothing from a reading whose figure the page does not print', () => {
    const rates: PageRate[] = [{ id: 'claude-opus-5', found: true, input: 5, output: 52 }];
    const [item] = compareGroup(rows, { models: rates }, ASOF, 'Claude Opus 5 | $5 | $25 |');
    expect(item!.status).toBe('unconfirmed');
    expect(item!.detail).toContain('$52, which the page does not print');
    expect(item!.page).toBeUndefined();
  });

  it('proves a real disagreement from the page’s own words', () => {
    const rates: PageRate[] = [{ id: 'claude-opus-5', found: true, input: 6, output: 30 }];
    const [item] = compareGroup(rows, { models: rates }, ASOF, 'Claude Opus 5 | $6 | $30 |');
    expect(item!.status).toBe('mismatch');
    expect(item!.proof?.map((figure) => [figure.field, figure.value])).toEqual([
      ['input', 6],
      ['output', 30],
    ]);
  });

  it('names every row on a page that could not be read', () => {
    const items = unreadPage(rows, 'HTTP 503');
    expect(items).toHaveLength(2);
    expect(
      items.every((i) => i.status === 'unconfirmed' && i.detail === 'page could not be read: HTTP 503'),
    ).toBe(true);
  });
});

describe('applyConfirmations', () => {
  it('moves the date on confirmed rows only, and says which', () => {
    const items = [
      { id: 'claude-opus-5', url: URL_A, status: 'confirmed' as const, detail: '' },
      { id: 'claude-opus-4-7', url: URL_A, status: 'mismatch' as const, detail: '' },
    ];
    const { overrides, bumped } = applyConfirmations([full, provenanceOnly, nameOnly], items, '2026-09-05');
    expect(bumped).toEqual(['claude-opus-5']);
    expect(overrides[0]).toEqual({ ...full, lastVerified: '2026-09-05' });
    expect(overrides[1]).toBe(provenanceOnly);
    expect(overrides[2]).toBe(nameOnly);
  });

  it('keeps the key order of the row it rewrites, so the file diff is one line', () => {
    const { overrides } = applyConfirmations(
      [full],
      [{ id: 'claude-opus-5', url: URL_A, status: 'confirmed', detail: '' }],
      '2026-09-05',
    );
    expect(Object.keys(overrides[0]!)).toEqual(Object.keys(full));
  });

  it('does not count a row already dated today', () => {
    const today = { ...full, lastVerified: '2026-09-05' };
    const { bumped } = applyConfirmations(
      [today],
      [{ id: full.id, url: URL_A, status: 'confirmed', detail: '' }],
      '2026-09-05',
    );
    expect(bumped).toEqual([]);
  });
});

describe('buildReport and isFreshReport', () => {
  const items = [
    { id: 'a', url: URL_A, status: 'confirmed' as const, detail: '' },
    { id: 'b', url: URL_A, status: 'mismatch' as const, detail: '' },
    { id: 'c', url: URL_B, status: 'unconfirmed' as const, detail: '' },
  ];
  const report = buildReport(ASOF, 'claude-opus-5', [{ url: URL_A, ok: true, modelIds: ['a', 'b'] }], items);

  it('totals the outcomes', () => {
    expect(report).toMatchObject({
      schemaVersion: VENDOR_CHECK_SCHEMA_VERSION,
      checkedAt: ASOF.toISOString(),
      extractionModel: 'claude-opus-5',
      confirmed: 1,
      mismatched: 1,
      unconfirmed: 1,
    });
  });

  it('is fresh for the morning it describes and stale after that', () => {
    expect(isFreshReport(report, new Date('2026-09-06T10:00:00.000Z'))).toBe(true);
    expect(isFreshReport(report, new Date('2026-09-07T11:00:00.000Z'))).toBe(false);
    expect(isFreshReport(undefined, ASOF)).toBe(false);
    expect(isFreshReport({ ...report, schemaVersion: 99 }, ASOF)).toBe(false);
    expect(isFreshReport({ ...report, checkedAt: 'never' }, ASOF)).toBe(false);
  });
});

describe('markdownTwinUrl (where a page keeps its markdown twin)', () => {
  it('appends .md to a plain address', () => {
    expect(markdownTwinUrl('https://platform.kimi.ai/docs/pricing/chat')).toBe(
      'https://platform.kimi.ai/docs/pricing/chat.md',
    );
  });
  it('puts .md before the query string, never on the last query value', () => {
    expect(
      markdownTwinUrl(
        'https://www.qwencloud.com/models/qwen3.8-omni-flash?region=ap-southeast-1&service-site=international',
      ),
    ).toBe(
      'https://www.qwencloud.com/models/qwen3.8-omni-flash.md?region=ap-southeast-1&service-site=international',
    );
  });
  it('puts .md before a fragment', () => {
    expect(markdownTwinUrl('https://example.com/pricing#chat')).toBe('https://example.com/pricing.md#chat');
  });
});

describe('hasHollowTable (a markdown twin whose tables the browser fills in)', () => {
  it("spots Kimi's exported price table: a frame with no rows", () => {
    const twin = `### K3 Series Models\n\n<table>\n  <thead>\n    <tr />\n  </thead>\n\n  <tbody />\n</table>\n`;
    expect(hasHollowTable(twin)).toBe(true);
  });

  it('spots an open-and-close tbody with nothing between', () => {
    expect(hasHollowTable('<table><tbody>\n  </tbody></table>')).toBe(true);
  });

  it('trusts a twin whose tables have rows, or that uses markdown tables', () => {
    expect(hasHollowTable('<table><tbody><tr><td>$2.00</td></tr></tbody></table>')).toBe(false);
    expect(hasHollowTable('| Model | Input |\n| --- | --- |\n| kimi-k3 | $3.00 |')).toBe(false);
  });
});

describe('htmlToText', () => {
  it('keeps the table cells and drops everything that is not content', () => {
    const html = `<html><head><style>p{}</style><script>var x = "<td>";</script></head>
      <body><!-- nav --><nav><a href="/">Home</a></nav>
      <h1>Pricing</h1><table><tr><th>Model</th><th>Input</th></tr>
      <tr><td>Opus&nbsp;5</td><td>$5 &amp; up</td></tr></table>
      <p>Line one<br/>line two &#36;3 &#x24;4</p></body></html>`;
    const text = htmlToText(html);
    expect(text).not.toContain('var x');
    expect(text).not.toContain('p{}');
    expect(text).toContain('Model | Input |');
    expect(text).toContain('Opus 5 | $5 & up |');
    expect(text).toContain('Line one\nline two $3 $4');
    expect(text).not.toMatch(/\n{3}/);
  });

  it('leaves an unknown entity alone rather than guessing', () => {
    expect(htmlToText('a &zzz; b')).toBe('a &zzz; b');
  });
});

describe('the DeepSeek reader’s request and reply', () => {
  it('meets JSON mode’s two requirements: the word json and an example of the shape', () => {
    const request = buildChatCompletionRequest('deepseek-v4-flash', 'USER');
    const system = request.messages[0]!.content;
    expect(system).toMatch(/json/i);
    expect(system).toContain(EXTRACTION_JSON_EXAMPLE);
    expect(system).toContain(EXTRACTION_SYSTEM_PROMPT);
    expect(request).toMatchObject({
      model: 'deepseek-v4-flash',
      response_format: { type: 'json_object' },
      max_tokens: CHAT_COMPLETION_MAX_TOKENS,
      temperature: 0,
      thinking: { type: 'disabled' },
    });
    expect(request.messages[1]).toEqual({ role: 'user', content: 'USER' });
    expect(JSON.parse(EXTRACTION_JSON_EXAMPLE)).toMatchObject({ models: expect.any(Array) });
  });

  it('quotes the problem back on the one retry', () => {
    const retry = buildChatCompletionRequest(
      'deepseek-v4-flash',
      'USER',
      'extraction did not contain a models array',
    );
    expect(retry.messages[0]!.content).toContain(
      'Your previous reply could not be used: extraction did not contain a models array',
    );
    expect(buildChatCompletionRequest('m', 'USER').messages[0]!.content).not.toContain('previous reply');
  });

  it('takes the text of the first choice and names every way there is none', () => {
    expect(
      chatCompletionText({ choices: [{ message: { content: '{"models":[]}' }, finish_reason: 'stop' }] }),
    ).toBe('{"models":[]}');
    expect(() => chatCompletionText({})).toThrow(/no choices/);
    expect(() =>
      chatCompletionText({ choices: [{ message: { content: '{' }, finish_reason: 'length' }] }),
    ).toThrow(/cut off/);
    expect(() =>
      chatCompletionText({ choices: [{ message: { content: 'x' }, finish_reason: 'content_filter' }] }),
    ).toThrow(/content filter/);
    expect(() =>
      chatCompletionText({ choices: [{ message: { content: '' }, finish_reason: 'stop' }] }),
    ).toThrow(/empty \(finish_reason stop\)/);
    expect(() => chatCompletionText({ choices: [{ message: {} }] })).toThrow(/finish_reason unknown/);
  });

  it('parses a bare object and forgives a code fence', () => {
    expect(parseJsonReply(' {"models": []} ')).toEqual({ models: [] });
    expect(parseJsonReply('```json\n{"models": []}\n```')).toEqual({ models: [] });
    expect(() => parseJsonReply('not json')).toThrow();
  });
});
