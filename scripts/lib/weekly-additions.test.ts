import { describe, expect, it } from 'vitest';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import {
  ANIMATION,
  BRIOPOST_LINE,
  CAPTION_LIMIT,
  addedByDate,
  additionGroup,
  caption,
  dollars,
  needsAnimation,
  previousWeek,
  renderWeeklyCard,
  renderWeeklyImage,
  weeklyAdditions,
  weeklyPages,
  type WeekAddition,
  type WeeklyAdditions,
} from './weekly-additions';

// Drawing and encoding 1200x1500 pictures is slow under coverage on CI; these tests get room for it.
const IMAGE_TEST_MS = 60_000;

const CHANGELOG = [
  '## 2026-11-29',
  '',
  '- **Added** `old-model` — Old ($1 in / $2 out per 1M)',
  '',
  '## 2026-12-02',
  '',
  '- **Added** `global.amazon.ergo-1.0` — Ergo 1.0 ($1 in / $3 out per 1M)',
  '- **Changed** `gpt-6` input: 2 → 3',
  '',
  '## 2026-12-02',
  '',
  '- **Added** `dashscope-qwen4-max` — Qwen 4 Max ($1.5 in / $4.5 out per 1M)',
  '- **Added** `gone-model` — Gone ($1 in / $1 out per 1M)',
  '',
  '## 2026-12-07',
  '',
  '- **Added** `next-week` — Next ($1 in / $1 out per 1M)',
].join('\n');

const model = (
  id: string,
  providerId: string,
  displayName: string,
  input: number,
  output: number,
  releaseDate?: string,
) => ({
  id,
  providerId,
  displayName,
  status: 'current',
  pricing: { input, output },
  ...(releaseDate ? { releaseDate } : {}),
});

const CATALOG = {
  providers: [
    { id: 'amazon', name: 'Amazon' },
    { id: 'alibaba', name: 'Alibaba (Qwen)' },
  ],
  models: [
    model('global.amazon.ergo-1.0', 'amazon', 'Ergo 1.0', 1, 3),
    model('dashscope-qwen4-max', 'alibaba', 'Qwen 4 Max', 1.5, 4.5),
    { ...model('gone-model', 'amazon', 'Gone', 1, 1), status: 'deprecated' },
    model('old-model', 'amazon', 'Old', 1, 2),
    model('next-week', 'amazon', 'Next', 1, 1),
  ],
} as unknown as PricingCatalog;

describe('the Monday post of last week’s additions', () => {
  it('includes specialized models like any other addition (owner decision 2026-12-17)', () => {
    const catalog = {
      providers: [{ id: 'openai', name: 'OpenAI' }],
      models: [
        {
          ...model('gpt-6-luna-healthcare', 'openai', 'GPT-6 Luna (Healthcare)', 0.1, 0.5),
          specialty: 'healthcare',
          basedOn: 'gpt-6-luna',
        },
        {
          ...model('gpt-6-cyber', 'openai', 'GPT-6 Cyber (Cybersecurity)', 20, 100),
          specialty: 'cybersecurity',
        },
        {
          ...model('gpt-5.5-cyber-preview', 'openai', 'GPT-5.5 Cyber Preview (Cybersecurity)', 12.5, 75),
          status: 'legacy',
          specialty: 'cybersecurity',
        },
      ],
    } as unknown as PricingCatalog;
    const changelog = [
      '## 2026-12-18',
      '',
      '- **Added** `gpt-6-luna-healthcare` — GPT-6 Luna (Healthcare) ($0.1 in / $0.5 out per 1M)',
      '- **Added** `gpt-6-cyber` — GPT-6 Cyber (Cybersecurity) ($20 in / $100 out per 1M)',
      '- **Added** `gpt-5.5-cyber-preview` — GPT-5.5 Cyber Preview (Cybersecurity) ($12.5 in / $75 out per 1M)',
    ].join('\n');
    const week = weeklyAdditions({ today: '2026-12-21', changelog, catalog });
    expect(week.models.map((m) => m.name).sort()).toEqual([
      'GPT-5.5 Cyber Preview (Cybersecurity)',
      'GPT-6 Cyber (Cybersecurity)',
      'GPT-6 Luna (Healthcare)',
    ]);
  });

  it('covers the Monday to Sunday before the run date', () => {
    expect(previousWeek('2026-12-07')).toEqual({ weekStart: '2026-11-30', weekEnd: '2026-12-06' });
    // A late run on Tuesday still reports the week before, not the one in progress.
    expect(previousWeek('2026-12-08')).toEqual({ weekStart: '2026-11-30', weekEnd: '2026-12-06' });
    expect(previousWeek('2026-12-13')).toEqual({ weekStart: '2026-11-30', weekEnd: '2026-12-06' });
  });

  it('reads each Added line under the date it was published', () => {
    expect(addedByDate(CHANGELOG).map((row) => `${row.date} ${row.id}`)).toEqual([
      '2026-11-29 old-model',
      '2026-12-02 global.amazon.ergo-1.0',
      '2026-12-02 dashscope-qwen4-max',
      '2026-12-02 gone-model',
      '2026-12-07 next-week',
    ]);
  });

  it('lists only live models added that week, with page links and plain company names', () => {
    const week = weeklyAdditions({ today: '2026-12-07', changelog: CHANGELOG, catalog: CATALOG });
    expect(week.models).toEqual([
      {
        id: 'dashscope-qwen4-max',
        name: 'Qwen 4 Max',
        vendor: 'Alibaba',
        input: 1.5,
        output: 4.5,
        url: 'https://promptspend.com/models/dashscope-qwen4-max/',
        releaseDate: null,
        group: 'undated',
      },
      {
        id: 'global.amazon.ergo-1.0',
        name: 'Ergo 1.0',
        vendor: 'Amazon',
        input: 1,
        output: 3,
        url: 'https://promptspend.com/models/global-amazon-ergo-1-0/',
        releaseDate: null,
        group: 'undated',
      },
    ]);
  });

  it('ends the caption with #Briopost and the Briopost line, each exactly once', () => {
    const text = caption(weeklyAdditions({ today: '2026-12-07', changelog: CHANGELOG, catalog: CATALOG }));
    expect(text.split('\n').at(-1)).toBe(BRIOPOST_LINE);
    expect(text.match(/#Briopost\b/g)).toHaveLength(1);
    expect(text.match(/Created and posted with Briopost/g)).toHaveLength(1);
    expect(text).not.toMatch(/BrioPost|Brio post/);
    expect(text).toContain('2 models added to PromptSpend last week (Nov 30 to Dec 6, 2026).');
    expect(text).toContain('Also added (release date not confirmed yet):');
    expect(text).toContain('• Qwen 4 Max (Alibaba): $1.50 in / $4.50 out per 1M tokens');
  });

  it(
    'includes new image and video models, each with its own unit',
    () => {
      const added = {
        kind: 'image' as const,
        id: 'alibaba-qwen-image-3-5',
        name: 'Qwen Image 3.5',
        vendor: 'Alibaba (Qwen)',
        path: '/images/alibaba-qwen-image-3-5/',
        date: '2026-12-02',
        usd: 0.012,
        unit: 'image' as const,
        price: 'from $0.012 per image',
        releaseDate: '2026-12-01',
        retired: false,
      };
      const args = { today: '2026-12-07', changelog: CHANGELOG, catalog: CATALOG };
      const week = weeklyAdditions({
        ...args,
        media: [
          added,
          { ...added, id: 'late', date: '2026-12-07' },
          { ...added, id: 'retired', retired: true },
        ],
      });
      expect(week.models.map((m) => [m.id, m.group])).toEqual([
        ['alibaba-qwen-image-3-5', 'launch'],
        ['dashscope-qwen4-max', 'undated'],
        ['global.amazon.ergo-1.0', 'undated'],
      ]);
      const text = caption(week);
      expect(text).toContain('• Qwen Image 3.5 (Alibaba, image model): from $0.012 per image');
      expect(text).toContain('Image models: https://promptspend.com/images/');
      expect(text).not.toContain('Video models:');
      // A week with nothing but media still has a post and a picture.
      const only = weeklyAdditions({ ...args, changelog: '', media: [added] });
      expect(caption(only)).toContain('One model added to PromptSpend last week');
      expect(renderWeeklyCard(only).subarray(1, 4).toString('ascii')).toBe('PNG');
    },
    IMAGE_TEST_MS,
  );

  it('prints prices with at least two decimals', () => {
    expect(dollars(1.5)).toBe('$1.50');
    expect(dollars(3)).toBe('$3.00');
    expect(dollars(0.075)).toBe('$0.075');
    expect(dollars(12.5)).toBe('$12.50');
  });

  it(
    'draws a 1200x1500 PNG, the same bytes every time',
    () => {
      const week = weeklyAdditions({ today: '2026-12-07', changelog: CHANGELOG, catalog: CATALOG });
      const first = renderWeeklyCard(week);
      expect(first.subarray(1, 4).toString('ascii')).toBe('PNG');
      expect(first.readUInt32BE(16)).toBe(1200);
      expect(first.readUInt32BE(20)).toBe(1500);
      expect(renderWeeklyCard(week).equals(first)).toBe(true);
    },
    IMAGE_TEST_MS,
  );
});

/** A week of made-up additions: `launches` new ones, `older` earlier ones, `undated` with no date. */
function syntheticWeek(launches: number, older: number, undated = 0): WeeklyAdditions {
  const models: WeekAddition[] = [];
  const add = (group: WeekAddition['group'], i: number, releaseDate: string | null) =>
    models.push({
      id: `${group}-${i}`,
      name: `${group === 'launch' ? 'Fresh' : group === 'older' ? 'Veteran' : 'Mystery'} Model ${i} Extended Thinking Edition`,
      vendor: ['Alibaba', 'Amazon', 'Mistral', 'StepFun', 'Zhipu AI'][i % 5] ?? 'Alibaba',
      input: 0.05 * (i + 1),
      output: 0.2 * (i + 1),
      url: `https://promptspend.com/models/${group}-${i}/`,
      releaseDate,
      group,
    });
  for (let i = 0; i < launches; i++) add('launch', i, '2026-12-01');
  for (let i = 0; i < older; i++) add('older', i, '2025-06-01');
  for (let i = 0; i < undated; i++) add('undated', i, null);
  return { weekStart: '2026-11-30', weekEnd: '2026-12-06', launchWindowDays: 30, models };
}

describe('new launches, older models and undated ones', () => {
  it('counts a release in the 30 days up to the week’s end as a launch', () => {
    expect(additionGroup('2026-12-06', '2026-12-06')).toBe('launch');
    expect(additionGroup('2026-11-06', '2026-12-06')).toBe('launch');
    expect(additionGroup('2026-11-05', '2026-12-06')).toBe('older');
    expect(additionGroup('2025-04-30', '2026-12-06')).toBe('older');
    // No date, or only a month, is said plainly rather than guessed.
    expect(additionGroup(null, '2026-12-06')).toBe('undated');
    expect(additionGroup(undefined, '2026-12-06')).toBe('undated');
    expect(additionGroup('2026-08', '2026-12-06')).toBe('undated');
  });

  it('reads the release date from the catalog and lists launches first', () => {
    const catalog = {
      ...CATALOG,
      models: [
        model('global.amazon.ergo-1.0', 'amazon', 'Ergo 1.0', 1, 3, '2025-04-30'),
        model('dashscope-qwen4-max', 'alibaba', 'Qwen 4 Max', 1.5, 4.5, '2026-11-16'),
      ],
    } as unknown as PricingCatalog;
    const week = weeklyAdditions({ today: '2026-12-07', changelog: CHANGELOG, catalog });
    expect(week.models.map((m) => [m.name, m.group, m.releaseDate])).toEqual([
      ['Qwen 4 Max', 'launch', '2026-11-16'],
      ['Ergo 1.0', 'older', '2025-04-30'],
    ]);
    const text = caption(week);
    expect(text).toContain(
      '2 models added to PromptSpend last week (Nov 30 to Dec 6, 2026): one new launch and one older model now priced.',
    );
    expect(text.indexOf('New launches (released in the last 30 days):')).toBeLessThan(
      text.indexOf('Older models, now priced on PromptSpend too:'),
    );
  });

  it('keeps every model in a big week’s caption, under LinkedIn’s limit', () => {
    const week = syntheticWeek(14, 40, 3);
    const text = caption(week);
    expect(text.length).toBeLessThanOrEqual(CAPTION_LIMIT);
    expect(text).toContain(
      '57 models added to PromptSpend last week (Nov 30 to Dec 6, 2026): 14 new launches, 40 older models now priced and 3 without a confirmed release date yet.',
    );
    // Every launch keeps its prices; the older ones are shortened by lab only as far as needed.
    for (const launch of week.models.filter((m) => m.group === 'launch'))
      expect(text).toContain(`• ${launch.name} (`);
    expect(text.split('\n').at(-1)).toBe(BRIOPOST_LINE);
    expect(text.match(/#Briopost\b/g)).toHaveLength(1);
  });

  it('shortens the list with a link to the full one only when even names do not fit', () => {
    const text = caption(syntheticWeek(80, 80));
    expect(text.length).toBeLessThanOrEqual(CAPTION_LIMIT);
    expect(text).toMatch(/• and \d+ more: https:\/\/promptspend\.com\/changes\//);
    expect(text.split('\n').at(-1)).toBe(BRIOPOST_LINE);
  });
});

describe('one card, or a looping animation when one is not enough', () => {
  it(
    'stays a single PNG for up to eight models',
    () => {
      const week = syntheticWeek(5, 3);
      expect(needsAnimation(week)).toBe(false);
      expect(renderWeeklyImage(week).format).toBe('png');
    },
    IMAGE_TEST_MS,
  );

  it('pages every model, eight to a page, group by group, after a cover', () => {
    // 14 launches (2 pages) + 40 older (5 pages) + 3 undated (1 page) + the cover.
    expect(weeklyPages(syntheticWeek(14, 40, 3))).toHaveLength(9);
    expect(weeklyPages(syntheticWeek(9, 0))).toHaveLength(3);
  });

  it(
    'loops forever, opens and ends on the cover, and stays well under the upload limit',
    () => {
      const week = syntheticWeek(9, 0);
      expect(needsAnimation(week)).toBe(true);
      const image = renderWeeklyImage(week);
      expect(image.format).toBe('gif');
      const gif = image.bytes;
      expect(gif.subarray(0, 6).toString('ascii')).toBe('GIF89a');
      expect(gif.readUInt16LE(6)).toBe(1200);
      expect(gif.readUInt16LE(8)).toBe(1500);
      expect(gif.includes(Buffer.from('NETSCAPE2.0', 'ascii'))).toBe(true);
      // Delays, in order, read from each frame's control block.
      const delays: number[] = [];
      for (
        let at = gif.indexOf(Buffer.from([0x21, 0xf9, 0x04]));
        at >= 0;
        at = gif.indexOf(Buffer.from([0x21, 0xf9, 0x04]), at + 1)
      ) {
        if (gif[at + 7] === 0 && gif[at + 8] === 0x2c) delays.push(gif.readUInt16LE(at + 4));
      }
      const pages = weeklyPages(week).length; // cover + 2
      const slides = pages * ANIMATION.slideSteps; // into each page, then back to the cover
      expect(delays).toHaveLength(1 + slides + pages);
      expect(delays[0]).toBe(ANIMATION.coverFirst);
      expect(delays.at(-1)).toBe(ANIMATION.coverLast);
      expect(delays.filter((d) => d === ANIMATION.hold)).toHaveLength(pages - 1);
      expect(gif.length).toBeLessThan(8 * 1024 * 1024);
      // Same week, same bytes.
      expect(renderWeeklyImage(week).bytes.equals(gif)).toBe(true);
    },
    IMAGE_TEST_MS,
  );
});
