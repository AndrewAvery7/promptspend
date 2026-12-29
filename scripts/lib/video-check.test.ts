import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FIXTURE_PER_SECOND,
  FIXTURE_TOKEN_BILLED,
  FIXTURE_WITH_SOUND,
  fixtureVideoCatalog,
} from '../../src/lib/video/test-fixtures';
import { videoCatalogHash, type VideoCatalog, type VideoModel } from '../../src/lib/video/types';
import {
  applyVideoConfirmations,
  applyVideoReviewFlags,
  buildVideoReport,
  checkVideoRows,
  groupVideoRows,
  stripEndedIntros,
  unreadVideoPage,
  videoFiguresToConfirm,
} from './video-check';

const XAI_URL = FIXTURE_PER_SECOND.provenance.verifiedUrl;
const XAI_PAGE = `Video generation
grok-imagine-video-1.5  480p $0.08 per second  720p $0.14 per second  1080p $0.25 per second`;

describe('video vendor-page check', () => {
  it('groups rows by the page they were read on, and filters with --only', () => {
    const pages = groupVideoRows(fixtureVideoCatalog());
    expect(pages.size).toBe(3);
    expect([...groupVideoRows(fixtureVideoCatalog(), 'grok').keys()]).toEqual([XAI_URL]);
  });

  it('confirms a row whose every per-second price sits next to its name', () => {
    const [item] = checkVideoRows([FIXTURE_PER_SECOND], XAI_URL, XAI_PAGE);
    expect(item!.status).toBe('confirmed');
  });

  it("recognizes a name printed with hyphens, as ByteDance's worked examples do", () => {
    const page = `Dreamina-Seedance-2.6 | $1.264 per video $0.253 per second | $0.622 per second | $1.011 per second`;
    expect(checkVideoRows([FIXTURE_TOKEN_BILLED], 'u', page)[0]!.status).toBe('confirmed');
  });

  it('names the price it could not find', () => {
    const page = XAI_PAGE.replace('$0.25', '$0.30');
    const [item] = checkVideoRows([FIXTURE_PER_SECOND], XAI_URL, page);
    expect(item!.status).toBe('mismatch');
    expect(item!.detail).toContain('1080p $0.25/s');
  });

  it('does not confirm a row the page never names, and records an unread page', () => {
    expect(checkVideoRows([FIXTURE_WITH_SOUND], XAI_URL, XAI_PAGE)[0]!.status).toBe('unconfirmed');
    const unread = unreadVideoPage([FIXTURE_WITH_SOUND, FIXTURE_TOKEN_BILLED], XAI_URL, 'HTTP 503');
    expect(unread.map((i) => i.status)).toEqual(['unconfirmed', 'unconfirmed']);
  });

  it('asks for credits, not dollars, where the vendor prices in credits', () => {
    const runway: VideoModel = {
      ...FIXTURE_PER_SECOND,
      id: 'runway-gen-4-5',
      vendorModelId: 'gen4.5',
      displayName: 'Gen-4.5',
      prices: [
        {
          resolution: 'any',
          audio: 'any',
          usdPerSecond: 0.12,
          basis: 'vendor-stated',
          label: '12 credits a second at $0.01 a credit',
        },
      ],
    };
    expect(videoFiguresToConfirm(runway)).toEqual([{ what: 'any $0.12/s', spellings: ['12'] }]);
  });

  it("checks a calculated price's token rates, not PromptSpend's arithmetic", () => {
    const calculated: VideoModel = {
      ...FIXTURE_TOKEN_BILLED,
      prices: [
        {
          ...FIXTURE_TOKEN_BILLED.prices[0]!,
          basis: 'calculated',
          working: 'tokens × rate',
        },
      ],
      tokenRates: {
        videoPerMillion: 1.2,
        byResolution: { '480p': 1.2, '1080p': 2.4 },
      },
    };
    const what = videoFiguresToConfirm(calculated).map((f) => f.what);
    expect(what).toEqual(['480p token rate $1.2', '1080p token rate $2.4']);
  });

  it('moves dates on confirmed rows only, and flags a disagreement with the hash following', () => {
    const catalog = fixtureVideoCatalog();
    const checkedAt = new Date('2026-12-20T09:00:00Z');
    const items = [
      ...checkVideoRows([FIXTURE_PER_SECOND], XAI_URL, XAI_PAGE),
      ...checkVideoRows([FIXTURE_WITH_SOUND], 'u', 'veo-3.1-fast-generate-001 720p $0.10 $0.12'),
    ];
    const dated = applyVideoConfirmations(catalog, items, checkedAt);
    expect(dated.bumped).toEqual([FIXTURE_PER_SECOND.id]);
    expect(dated.catalog.catalogHash).toBe(catalog.catalogHash);
    const flagged = applyVideoReviewFlags(dated.catalog, items, checkedAt);
    expect(flagged.flagged.map((f) => f.id)).toEqual([FIXTURE_WITH_SOUND.id]);
    expect(flagged.catalog.catalogHash).toBe(videoCatalogHash(flagged.catalog));
    expect(flagged.catalog.catalogHash).not.toBe(catalog.catalogHash);
  });

  it('removes an introductory offer the day after it ends, and leaves a running one', () => {
    const intro = {
      factor: 0.5,
      until: '2026-12-23',
      note: '50% off until 23 Dec',
    };
    const catalog = fixtureVideoCatalog([{ ...FIXTURE_PER_SECOND, intro }, FIXTURE_WITH_SOUND]);
    expect(stripEndedIntros(catalog, new Date('2026-12-23T12:00:00Z')).ended).toEqual([]);
    const after = stripEndedIntros(catalog, new Date('2026-12-24T06:00:00Z'));
    expect(after.ended).toEqual([FIXTURE_PER_SECOND.id]);
    expect(after.catalog.models[0]!.intro).toBeUndefined();
    // The standard prices underneath are untouched.
    expect(after.catalog.models[0]!.prices).toEqual(FIXTURE_PER_SECOND.prices);
    expect(after.catalog.catalogHash).toBe(videoCatalogHash(after.catalog));
  });

  it('builds a report that names its own section and the intros it ended', () => {
    const report = buildVideoReport(new Date('2026-12-24T06:00:00Z'), [], [], ['x']);
    expect(report.section).toBe('video');
    expect(report.introsEnded).toEqual(['x']);
  });

  it('the daily run reads every row of the published video catalog', () => {
    const catalog = JSON.parse(
      readFileSync(resolve(__dirname, '../../public/data/video.json'), 'utf8'),
    ) as VideoCatalog;
    const checked = [...groupVideoRows(catalog).values()]
      .flat()
      .map((m) => m.id)
      .sort();
    expect(checked).toEqual(catalog.models.map((m) => m.id).sort());
    expect(checked.length).toBeGreaterThan(0);
    const script = readFileSync(resolve(__dirname, '../verify-vendors.ts'), 'utf8');
    const main = script.slice(script.indexOf('async function main'));
    expect(main.indexOf('checkVideoPages(')).toBeGreaterThan(-1);
    expect(main.indexOf('checkVideoPages(')).toBeLessThan(main.indexOf('chooseReaders()'));
    const workflow = readFileSync(resolve(__dirname, '../../.github/workflows/sync-pricing.yml'), 'utf8');
    // A row it flags is then listed for a person, from the published file itself.
    expect(workflow).toContain('run: npx tsx scripts/review-inbox.ts');
    expect(readFileSync(resolve(__dirname, '../review-inbox.ts'), 'utf8')).toContain(
      'public/data/video.json',
    );
  });

  it('the morning workflow commits the video catalog and its report', () => {
    const workflow = readFileSync(resolve(__dirname, '../../.github/workflows/sync-pricing.yml'), 'utf8');
    const adds = workflow.split('\n').filter((line) => line.trim().startsWith('git add public/data/'));
    expect(adds.length).toBeGreaterThanOrEqual(3);
    for (const line of adds) {
      expect(line).toContain('public/data/video.json');
      expect(line).toContain('public/data/vendor-check-video.json');
    }
  });

  // 2026-12-20: the first filled video and image reports were plain
  // JSON.stringify output that Prettier re-wraps, so the deploy's format gate
  // failed on main for every run until someone noticed. The sync now formats
  // whatever it is about to commit; this keeps that list from falling behind.
  it('formats every file it commits before the first commit step', () => {
    const workflow = readFileSync(resolve(__dirname, '../../.github/workflows/sync-pricing.yml'), 'utf8');
    const lines = workflow.split('\n');
    const start = lines.findIndex((line) => line.includes('- name: Format the files this run writes'));
    expect(start).toBeGreaterThan(-1);
    const end = lines.findIndex((line, i) => i > start && line.trim() === '');
    const step = lines.slice(start, end).join(' ');
    expect(step).toContain('npx prettier --write');
    const formatted = new Set(step.split(/\s+/).filter((word) => /^[\w./-]+\.(json|md|ts)$/.test(word)));
    const adds = lines
      .map((line, i) => ({ line: line.trim(), i }))
      .filter(({ line }) => line.startsWith('git add '));
    expect(adds.length).toBeGreaterThanOrEqual(3);
    for (const { line, i } of adds) {
      expect(i).toBeGreaterThan(start);
      for (const path of line.split(/\s+/).slice(2)) expect(formatted, path).toContain(path);
    }
  });
});
