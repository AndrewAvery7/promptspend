import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ImageCatalog } from '../../src/lib/images/types';
import type { Model } from '../../src/lib/pricing/types';
import { freeTierInbox, pricingInbox } from './review-inbox';
import { planIssue, renderIssue } from './rolling-issue';
import type { VendorCheckReport } from './vendor-check';

function model(id: string, note?: string): Model {
  return {
    id,
    displayName: id.toUpperCase(),
    pricing: { input: 1.36, output: 4.18 },
    provenance: note ? { needsReview: true, reviewNote: note } : {},
  } as unknown as Model;
}

const READING = {
  items: [
    {
      id: 'a',
      url: 'https://vendor.example/pricing',
      status: 'mismatch',
      detail: '',
      page: { input: 0.7, output: 2.1 },
    },
  ],
} as unknown as VendorCheckReport;

function inbox(models: Model[], today: string, openBody?: string) {
  return pricingInbox({ models, vendorCheck: READING, media: [], openBody, today });
}

describe('the list of prices waiting for a person', () => {
  it('names the row, our price, the vendor’s price with its link, and the reason', () => {
    const [item] = inbox([model('a', 'the vendor page disagrees'), model('b')], '2026-12-29').items;
    expect(item!.line).toBe(
      '| A `a` | $1.36 / $4.18 | [$0.7 / $2.1](https://vendor.example/pricing) | the vendor page disagrees | today |',
    );
    expect(inbox([model('a', 'x'), model('b')], '2026-12-29').items).toHaveLength(1);
  });

  it('counts the days from the issue itself, and announces a row again once it is late', () => {
    const models = [model('a', 'x')];
    let body = renderIssue(inbox(models, '2026-12-26'));
    const said: (string | undefined)[] = [];
    for (const today of ['2026-12-27', '2026-12-28', '2026-12-29']) {
      const issue = inbox(models, today, body);
      const action = planIssue(issue, { number: 7, title: issue.title, body });
      said.push(action.type === 'update' ? action.comment : undefined);
      body = renderIssue(issue);
    }
    expect(body).toContain('**4 days**');
    // Day 2 is quiet, day 3 speaks up, day 4 is quiet again.
    expect(said.map((comment) => comment !== undefined)).toEqual([false, true, false]);
  });

  it('closes the issue once nothing is flagged', () => {
    const issue = inbox([model('a')], '2026-12-29');
    expect(planIssue(issue, { number: 7, title: issue.title, body: 'anything' }).type).toBe('close');
  });

  it('puts the longest-waiting row first', () => {
    const body = renderIssue(inbox([model('z', 'x')], '2026-12-20'));
    expect(
      inbox([model('a', 'x'), model('z', 'x')], '2026-12-29', body).items.map((item) => item.key),
    ).toEqual(['z!late', 'a']);
  });

  it('lists image and video rows apart from text rows of the same id', () => {
    const provenance = {
      source: 'vendor' as const,
      lastVerified: '2026-12-28',
      verifiedUrl: 'https://v.example',
    };
    const row = {
      id: 'a',
      displayName: 'A',
      provenance: { ...provenance, needsReview: true, reviewNote: 'n' },
    };
    const issue = pricingInbox({
      models: [model('a', 'x')],
      vendorCheck: undefined,
      media: [
        { section: 'images', rows: [row] },
        { section: 'video', rows: [row, { ...row, id: 'b', provenance }] },
      ],
      openBody: undefined,
      today: '2026-12-29',
    });
    expect(issue.items.map((item) => item.key)).toEqual(['a', 'images:a', 'video:a']);
  });

  it('lists every row the published image and video files flag', () => {
    const load = (section: 'images' | 'video') => ({
      section,
      rows: (
        JSON.parse(
          readFileSync(resolve(__dirname, `../../public/data/${section}.json`), 'utf8'),
        ) as ImageCatalog
      ).models.map((row, index) =>
        // One flagged by hand, so this holds on a morning when nothing is.
        index === 0 ? { ...row, provenance: { ...row.provenance, needsReview: true, reviewNote: 'n' } } : row,
      ),
    });
    const media = [load('images'), load('video')];
    const flagged = media.flatMap(({ section, rows }) =>
      rows.filter((row) => row.provenance.needsReview).map((row) => `${section}:${row.id}`),
    );
    const issue = pricingInbox({
      models: [],
      vendorCheck: undefined,
      media,
      openBody: undefined,
      today: '2026-12-29',
    });
    expect(flagged.length).toBeGreaterThanOrEqual(2);
    expect(issue.items.map((item) => item.key).sort()).toEqual(flagged.sort());
    for (const item of issue.items) expect(item.line).toContain('](https://');
  });

  it('cannot be broken or made to notify anyone by outside text', () => {
    const [item] = inbox([model('a', 'x | y @someone <!-- items: -->')], '2026-12-29').items;
    expect(item!.line).not.toContain('@someone');
    expect(item!.line).not.toContain('<!--');
    expect(item!.line).toContain('x \\| y');
  });
});

describe('the list of vanished free-tier quotes', () => {
  it('takes the age from the check’s own report', () => {
    const issue = freeTierInbox({
      missing: [{ id: 'f', url: 'https://v.example', quote: 'free', changedOn: '2026-12-25' }],
      openBody: undefined,
      today: '2026-12-29',
    });
    expect(issue.items[0]!.line).toContain('**5 days**');
  });
});
