/**
 * The Monday "new on PromptSpend" post: last week's additions, as a LinkedIn
 * caption and a 4:5 image, for the scheduled task that drafts it in Briopost
 * (Andrew's request, 2026-12-02).
 *
 * The week is the Monday to Sunday before the run date. Additions are read
 * from docs/pricing-changelog.md, where the daily sync writes an "**Added**"
 * line under the date it published each model, and joined with the published
 * catalog for names, prices and the vendor. A model added and archived within
 * the week is left out: the post should only send people to live pages.
 *
 * Added is not the same as new (Andrew, 2026-12-07). A week's additions mix
 * models that just launched with older ones PromptSpend is pricing for the
 * first time, so they are split by the model's `releaseDate` (recorded from
 * the maker's announcement by the daily review task): released within
 * LAUNCH_WINDOW_DAYS of the week's end is a new launch, earlier is an older
 * model now priced, and no date yet is said plainly. Every addition still
 * appears in the post, prices included.
 *
 * New image and video models are in the post too (Andrew, 2026-12-30), dated by
 * the page ledger and priced per image or per second (src/lib/seo/media-additions.ts).
 *
 * When a week fits on one card it is one PNG; when it does not, the post is a
 * looping GIF of several pages (the cover first and last), so every model is
 * in the rotation (Andrew, 2026-12-07).
 *
 * The caption ends the way every Briopost-made post on Andrew's LinkedIn must:
 * `#Briopost` among the hashtags, then a last line naming Briopost. Pure apart
 * from reading the fonts, so the same week always draws the same image.
 */
import type { PricingCatalog } from '../../src/lib/pricing/types';
import type { MediaAddition } from '../../src/lib/seo/media-additions';
import { modelSlug } from '../../src/lib/seo/slug';
import { encodeGif, indexFrames, type IndexedFrame } from './gif';
import { Canvas, measureText, roundedRect } from './raster';
import { THEME, fit, fonts, markPolygons, printable, wrap } from './share-card-image';

const SITE = 'https://promptspend.com';
export const BRIOPOST_LINE = 'Created and posted with Briopost: https://briopost.com';
export const HASHTAGS = '#AI #LLM #AIPricing #PromptSpend #Briopost';

/** Released this many days before the week's last day, or later, counts as a new launch. */
export const LAUNCH_WINDOW_DAYS = 30;

export type AdditionGroup = 'launch' | 'older' | 'undated';

interface AdditionBase {
  id: string;
  name: string;
  vendor: string;
  url: string;
  /** The maker's release date (YYYY-MM-DD), or null when none is recorded yet. */
  releaseDate: string | null;
  group: AdditionGroup;
}

/** A text model, in USD per 1M tokens. */
interface TextAddition extends AdditionBase {
  kind?: undefined;
  input: number;
  output: number;
}

/** An image or video model: its lowest price, with its own unit. */
interface MediaWeekAddition extends AdditionBase {
  kind: MediaAddition['kind'];
  usd: number;
  unit: MediaAddition['unit'];
  /** As text, unit included: "from $0.012 per image". */
  price: string;
}

export type WeekAddition = TextAddition | MediaWeekAddition;

export interface WeeklyAdditions {
  weekStart: string;
  weekEnd: string;
  launchWindowDays: number;
  models: WeekAddition[];
}

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The Monday-to-Sunday week before `today` (YYYY-MM-DD). */
export function previousWeek(today: string): { weekStart: string; weekEnd: string } {
  const t = Date.parse(`${today}T00:00:00Z`);
  const sinceMonday = (new Date(t).getUTCDay() + 6) % 7;
  const thisMonday = t - sinceMonday * DAY;
  return { weekStart: iso(thisMonday - 7 * DAY), weekEnd: iso(thisMonday - DAY) };
}

/** Catalog ids the changelog records as added on each date. */
export function addedByDate(changelog: string): { date: string; id: string }[] {
  const out: { date: string; id: string }[] = [];
  let date = '';
  for (const line of changelog.split(/\r?\n/)) {
    const heading = /^## (\d{4}-\d{2}-\d{2})\s*$/.exec(line);
    if (heading) {
      date = heading[1] ?? '';
      continue;
    }
    const added = /^- \*\*Added\*\* `([^`]+)`/.exec(line);
    if (added?.[1] && date) out.push({ date, id: added[1] });
  }
  return out;
}

/** Which group a model belongs to, given the week's last day. */
export function additionGroup(releaseDate: string | null | undefined, weekEnd: string): AdditionGroup {
  if (!releaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) return 'undated';
  const cutoff = iso(Date.parse(`${weekEnd}T00:00:00Z`) - LAUNCH_WINDOW_DAYS * DAY);
  return releaseDate >= cutoff ? 'launch' : 'older';
}

const GROUP_ORDER: AdditionGroup[] = ['launch', 'older', 'undated'];

export function weeklyAdditions(args: {
  today: string;
  changelog: string;
  catalog: PricingCatalog;
  /** Image and video models added since their sections opened. */
  media?: readonly MediaAddition[];
}): WeeklyAdditions {
  const { weekStart, weekEnd } = previousWeek(args.today);
  // "Alibaba (Qwen)" reads badly inside the post's own brackets; the company name is enough.
  const company = (name: string): string => name.replace(/\s*\(.*\)$/, '');
  const vendors = new Map(args.catalog.providers.map((provider) => [provider.id, company(provider.name)]));
  const byId = new Map(args.catalog.models.map((model) => [model.id, model]));
  const seen = new Set<string>();
  const models: WeekAddition[] = [];
  for (const { date, id } of addedByDate(args.changelog)) {
    if (date < weekStart || date > weekEnd || seen.has(id)) continue;
    const model = byId.get(id);
    if (!model || model.status === 'deprecated') continue;
    seen.add(id);
    const releaseDate = model.releaseDate ?? null;
    models.push({
      id,
      name: model.displayName,
      vendor: vendors.get(model.providerId) ?? model.providerId,
      input: model.pricing.input,
      output: model.pricing.output,
      url: `${SITE}/models/${modelSlug(id)}/`,
      releaseDate,
      group: additionGroup(releaseDate, weekEnd),
    });
  }
  for (const added of args.media ?? []) {
    if (added.date < weekStart || added.date > weekEnd || added.retired) continue;
    models.push({
      kind: added.kind,
      id: added.id,
      name: added.name,
      vendor: company(added.vendor),
      usd: added.usd,
      unit: added.unit,
      price: added.price,
      url: `${SITE}${added.path}`,
      releaseDate: added.releaseDate,
      group: additionGroup(added.releaseDate, weekEnd),
    });
  }
  models.sort(
    (a, b) =>
      GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
      a.vendor.localeCompare(b.vendor) ||
      a.name.localeCompare(b.name, 'en', { numeric: true }),
  );
  return { weekStart, weekEnd, launchWindowDays: LAUNCH_WINDOW_DAYS, models };
}

export function inGroup(week: WeeklyAdditions, group: AdditionGroup): WeekAddition[] {
  return week.models.filter((model) => model.group === group);
}

/** $1.50, $0.15, $0.075: two decimals at least, more only when the price needs them. */
export function dollars(value: number): string {
  const text = value.toFixed(6).replace(/0+$/, '');
  const [whole, fraction = ''] = text.split('.');
  return `$${whole}.${fraction.padEnd(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayLabel(date: string): string {
  return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
}
export function weekLabel(week: { weekStart: string; weekEnd: string }): string {
  return `${dayLabel(week.weekStart)} to ${dayLabel(week.weekEnd)}, ${week.weekEnd.slice(0, 4)}`;
}
function releasedLabel(model: WeekAddition, weekEnd: string): string {
  if (!model.releaseDate) return '';
  const sameYear = model.releaseDate.slice(0, 4) === weekEnd.slice(0, 4);
  return `released ${dayLabel(model.releaseDate)}${sameYear ? '' : `, ${model.releaseDate.slice(0, 4)}`}`;
}

const GROUP_TEXT: Record<AdditionGroup, { title: string; caption: (days: number) => string; card: string }> =
  {
    launch: {
      title: 'New launches',
      caption: (days) => `New launches (released in the last ${days} days):`,
      card: 'Released in the last 30 days',
    },
    older: {
      title: 'Older models, now priced',
      caption: () => 'Older models, now priced on PromptSpend too:',
      card: 'Released earlier, priced here for the first time',
    },
    undated: {
      title: 'Also added',
      caption: () => 'Also added (release date not confirmed yet):',
      card: 'Release date not confirmed yet',
    },
  };

const priceLine = (model: WeekAddition) =>
  model.kind
    ? `• ${model.name} (${model.vendor}, ${model.kind} model): ${model.price}`
    : `• ${model.name} (${model.vendor}): ${dollars(model.input)} in / ${dollars(model.output)} out per 1M tokens`;

function headline(week: WeeklyAdditions): string {
  const count = week.models.length;
  const launches = inGroup(week, 'launch').length;
  const older = inGroup(week, 'older').length;
  const undated = inGroup(week, 'undated').length;
  const head =
    count === 1
      ? `One model added to PromptSpend last week (${weekLabel(week)})`
      : `${count} models added to PromptSpend last week (${weekLabel(week)})`;
  const parts = [
    launches ? `${launches === 1 ? 'one new launch' : `${launches} new launches`}` : '',
    older ? `${older === 1 ? 'one older model' : `${older} older models`} now priced` : '',
    undated ? `${undated} without a confirmed release date yet` : '',
  ].filter(Boolean);
  if (count === 1 || parts.length < 2) return `${head}.`;
  const list =
    parts.length === 2 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  return `${head}: ${list}.`;
}

/** Where a week's image or video models are compared, when it has any. */
function sections(week: WeeklyAdditions): string {
  const has = (kind: MediaAddition['kind']) => week.models.some((model) => model.kind === kind);
  return `${has('image') ? ` Image models: ${SITE}/images/` : ''}${has('video') ? ` Video models: ${SITE}/video/` : ''}`;
}

/** The price note over the rows: the token unit, unless no text model is among them. */
function unitNote(models: readonly WeekAddition[]): string {
  const text = models.some((model) => !model.kind);
  const media = models.some((model) => model.kind);
  if (!text) return 'lowest listed price';
  return media ? 'text models per 1M tokens, in / out' : 'per 1M tokens, in / out';
}

/** The post text. LinkedIn caps a post at 3,000 characters; this keeps under 2,900. */
export const CAPTION_LIMIT = 2900;

export function caption(week: WeeklyAdditions): string {
  const tail = [
    '',
    `Every price on PromptSpend links to the maker's own page and shows when it was last confirmed. Every model added last week, with prices: ${SITE}/changes/ Compare them all at ${SITE}/models/${sections(week)}`,
    '',
    HASHTAGS,
    BRIOPOST_LINE,
  ];
  // Launches always keep their prices. The other groups shorten together, most detailed
  // first: price lines, then each lab's model names, then a count per lab.
  const shortLines = (models: readonly WeekAddition[], level: number): string[] => {
    if (level === 0) return models.map(priceLine);
    const vendors = new Map<string, string[]>();
    for (const model of models) vendors.set(model.vendor, [...(vendors.get(model.vendor) ?? []), model.name]);
    return [...vendors].map(([vendor, names]) =>
      level === 1 ? `• ${vendor}: ${names.join(', ')}` : `• ${vendor} (${names.length})`,
    );
  };
  const build = (level: number, listCap: number): string => {
    const lines = [headline(week)];
    for (const group of GROUP_ORDER) {
      const models = inGroup(week, group);
      if (models.length === 0) continue;
      lines.push('', GROUP_TEXT[group].caption(week.launchWindowDays));
      if (group !== 'launch') lines.push(...shortLines(models, level));
      else {
        lines.push(...models.slice(0, listCap).map(priceLine));
        if (models.length > listCap) lines.push(`• and ${models.length - listCap} more: ${SITE}/changes/`);
      }
    }
    return [...lines, ...tail].join('\n');
  };
  for (const level of [0, 1, 2]) {
    const text = build(level, Infinity);
    if (text.length <= CAPTION_LIMIT) return text;
  }
  for (let cap = 20; cap >= 0; cap--) {
    const text = build(2, cap);
    if (text.length <= CAPTION_LIMIT) return text;
  }
  return build(2, 0);
}

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 1500;
const MAX_ROWS = 8;
const PAD = 60;
const INNER = PAD + 56;
const RIGHT = CARD_WIDTH - INNER;
const MARK = 60;

/** One card is enough for this many models; more become a looping animation. */
export function needsAnimation(week: WeeklyAdditions): boolean {
  return week.models.length > MAX_ROWS;
}

/** Frame, mark, wordmark, optional page counter and footer: what every page shares. */
function drawChrome(canvas: Canvas, page?: { index: number; total: number }): void {
  const f = fonts();
  canvas.fill([roundedRect(PAD, PAD, CARD_WIDTH - PAD * 2, CARD_HEIGHT - PAD * 2, 28)], THEME.border);
  canvas.fill(
    [roundedRect(PAD + 2, PAD + 2, CARD_WIDTH - PAD * 2 - 4, CARD_HEIGHT - PAD * 2 - 4, 26)],
    THEME.surface,
  );
  canvas.fill(markPolygons(INNER, INNER, MARK), THEME.accent);
  const wordSize = 42;
  const baseline = INNER + MARK / 2 + wordSize * 0.36;
  const prompt = canvas.text(f.display, wordSize, INNER + MARK + 18, baseline, 'Prompt', THEME.ink);
  canvas.text(f.display, wordSize, INNER + MARK + 18 + prompt, baseline, 'Spend', THEME.accent);
  if (page) {
    const label = `${page.index} / ${page.total}`;
    canvas.text(f.mono, 26, RIGHT - measureText(f.mono, 26, label), baseline, label, THEME.muted);
  }
  canvas.text(
    f.body,
    24,
    INNER,
    CARD_HEIGHT - PAD - 56,
    printable(f.body, 'promptspend.com | every price links to its source'),
    THEME.muted,
  );
}

/** Kicker, headline and subline under the mark; returns where the content starts. */
function drawHeading(canvas: Canvas, kicker: string, title: string, sub: string): number {
  const f = fonts();
  let y = INNER + MARK + 92;
  canvas.text(f.label, 22, INNER, y, printable(f.label, kicker.toUpperCase()), THEME.accent);
  y += 86;
  canvas.text(
    f.display,
    72,
    INNER,
    y,
    fit(f.display, 72, printable(f.display, title), RIGHT - INNER),
    THEME.ink,
  );
  y += 54;
  canvas.text(f.body, 26, INNER, y, fit(f.body, 26, printable(f.body, sub), RIGHT - INNER), THEME.muted);
  return y + 44;
}

function drawRows(canvas: Canvas, y: number, models: readonly WeekAddition[], weekEnd: string): number {
  const f = fonts();
  const rowH = 104;
  for (const model of models) {
    canvas.fill([roundedRect(INNER, y, RIGHT - INNER, 2, 1)], THEME.border);
    const price = model.kind
      ? model.price.replace(' per second of video', ' / second').replace(' per image', ' / image')
      : `${dollars(model.input)} / ${dollars(model.output)}`;
    const priceW = measureText(f.mono, 30, price);
    canvas.text(f.mono, 30, RIGHT - priceW, y + 62, price, THEME.ink);
    const nameW = RIGHT - INNER - priceW - 32;
    canvas.text(
      f.label,
      32,
      INNER,
      y + 50,
      fit(f.label, 32, printable(f.label, model.name), nameW),
      THEME.ink,
    );
    const sub = [model.vendor, releasedLabel(model, weekEnd)].filter(Boolean).join(' · ');
    canvas.text(f.body, 22, INNER, y + 84, fit(f.body, 22, printable(f.body, sub), nameW), THEME.muted);
    y += rowH;
  }
  canvas.fill([roundedRect(INNER, y, RIGHT - INNER, 2, 1)], THEME.border);
  return y;
}

const singleHeadline = (week: WeeklyAdditions): string => {
  const count = week.models.length;
  if (inGroup(week, 'launch').length === count) return count === 1 ? 'One new model' : `${count} new models`;
  return count === 1 ? 'One model added' : `${count} models added`;
};

/** The 4:5 image for a week that fits on one card: a headline and one row per model. */
export function renderWeeklyCard(week: WeeklyAdditions): Buffer {
  const canvas = new Canvas(CARD_WIDTH, CARD_HEIGHT, THEME.bg);
  drawChrome(canvas);
  const y = drawHeading(
    canvas,
    'Added last week',
    singleHeadline(week),
    `Added ${weekLabel(week)} | ${unitNote(week.models)}`,
  );
  drawRows(canvas, y, week.models.slice(0, MAX_ROWS), week.weekEnd);
  return canvas.png();
}

/** The cover of the animation: the week's count and one panel per group. */
function drawCover(canvas: Canvas, week: WeeklyAdditions): void {
  const f = fonts();
  let y = drawHeading(canvas, 'Added last week', singleHeadline(week), `Added ${weekLabel(week)}`);
  y += 10;
  for (const group of GROUP_ORDER) {
    const models = inGroup(week, group);
    if (models.length === 0) continue;
    const h = 150;
    canvas.fill([roundedRect(INNER, y, RIGHT - INNER, h, 22)], THEME.border);
    canvas.fill([roundedRect(INNER + 2, y + 2, RIGHT - INNER - 4, h - 4, 20)], THEME.surface2);
    const count = String(models.length);
    canvas.text(f.display, 76, INNER + 34, y + 102, count, THEME.accent);
    const textX = INNER + 34 + Math.max(measureText(f.display, 76, count), 90) + 28;
    canvas.text(f.label, 32, textX, y + 66, printable(f.label, GROUP_TEXT[group].title), THEME.ink);
    canvas.text(f.body, 24, textX, y + 106, printable(f.body, GROUP_TEXT[group].card), THEME.muted);
    y += h + 22;
  }
  const inputs = week.models.flatMap((model) => (model.kind ? [] : [model.input]));
  const range =
    inputs.length > 0
      ? `${inputs.length < week.models.length ? 'Text models from' : 'From'} ${dollars(Math.min(...inputs))} to ${dollars(Math.max(...inputs))} per 1M input tokens.`
      : 'Image and video models, each at its lowest listed price.';
  y += 34;
  canvas.text(f.label, 28, INNER, y, printable(f.label, range), THEME.ink);
  const vendors = new Map<string, number>();
  for (const model of week.models) vendors.set(model.vendor, (vendors.get(model.vendor) ?? 0) + 1);
  const labs = `From ${vendors.size} ${vendors.size === 1 ? 'lab' : 'labs'}: ${[...vendors]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([vendor, n]) => `${vendor} ${n}`)
    .join(', ')}.`;
  const lines = wrap(f.body, 26, printable(f.body, labs), RIGHT - INNER, 4);
  for (const line of lines) {
    y += 42;
    canvas.text(f.body, 26, INNER, y, line, THEME.muted);
  }
  y += 70;
  canvas.text(f.label, 26, INNER, y, printable(f.label, 'Every model and price follows.'), THEME.accent);
}

/** Every page of the animation, the cover first: up to eight rows per page, group by group. */
export function weeklyPages(week: WeeklyAdditions): Canvas[] {
  const plan: { group: AdditionGroup; models: WeekAddition[]; part: number; parts: number }[] = [];
  for (const group of GROUP_ORDER) {
    const models = inGroup(week, group);
    const parts = Math.ceil(models.length / MAX_ROWS);
    for (let part = 0; part < parts; part++) {
      plan.push({
        group,
        models: models.slice(part * MAX_ROWS, (part + 1) * MAX_ROWS),
        part: part + 1,
        parts,
      });
    }
  }
  const total = plan.length + 1;
  const cover = new Canvas(CARD_WIDTH, CARD_HEIGHT, THEME.bg);
  drawChrome(cover, { index: 1, total });
  drawCover(cover, week);
  const pages = [cover];
  plan.forEach((page, i) => {
    const canvas = new Canvas(CARD_WIDTH, CARD_HEIGHT, THEME.bg);
    drawChrome(canvas, { index: i + 2, total });
    const count = inGroup(week, page.group).length;
    const kicker =
      page.group === 'launch'
        ? `Released in the last ${week.launchWindowDays} days`
        : page.group === 'older'
          ? 'Released earlier, priced here for the first time'
          : 'Release date not confirmed yet';
    const sub = `${count} ${count === 1 ? 'model' : 'models'}${page.parts > 1 ? `, part ${page.part} of ${page.parts}` : ''} | ${unitNote(page.models)}`;
    const y = drawHeading(canvas, kicker, GROUP_TEXT[page.group].title, sub);
    drawRows(canvas, y, page.models, week.weekEnd);
    pages.push(canvas);
  });
  return pages;
}

/** Timing, in hundredths of a second (every value a multiple of 4, as 25 fps video would need). */
export const ANIMATION = { coverFirst: 300, hold: 360, coverLast: 52, slideSteps: 5, slideStep: 4 } as const;

// The band that slides between pages: under the mark row, above the footer, inside the card frame.
const BAND = { x0: PAD + 2, x1: CARD_WIDTH - PAD - 2, y0: INNER + MARK + 30, y1: CARD_HEIGHT - PAD - 100 };

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The in-between frames of a carousel push from page a to page b (palette indices). */
function slide(a: Uint8Array, b: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [];
  const len = BAND.x1 - BAND.x0;
  for (let i = 1; i <= ANIMATION.slideSteps; i++) {
    const p = ease(i / (ANIMATION.slideSteps + 1));
    const dx = Math.round(p * len);
    // The page counter and anything else outside the band switch halfway.
    const frame = (p < 0.5 ? a : b).slice();
    for (let y = BAND.y0; y < BAND.y1; y++) {
      const row = y * CARD_WIDTH + BAND.x0;
      const fromA = len - dx;
      frame.set(a.subarray(row + dx, row + len), row);
      frame.set(b.subarray(row, row + dx), row + fromA);
    }
    frames.push(frame);
  }
  return frames;
}

/** The looping animation: cover, each page in turn sliding in, back to the cover. */
export function renderWeeklyAnimation(week: WeeklyAdditions): Buffer {
  const pages = weeklyPages(week);
  const { palette, pages: indexed } = indexFrames(pages.map((page) => page.pixels));
  const cover = indexed[0]!;
  const frames: IndexedFrame[] = [{ indices: cover, delayCs: ANIMATION.coverFirst }];
  let previous = cover;
  for (const page of [...indexed.slice(1), cover]) {
    for (const between of slide(previous, page))
      frames.push({ indices: between, delayCs: ANIMATION.slideStep });
    frames.push({ indices: page, delayCs: page === cover ? ANIMATION.coverLast : ANIMATION.hold });
    previous = page;
  }
  return encodeGif(CARD_WIDTH, CARD_HEIGHT, palette, frames);
}

/** The week's image: one PNG when it fits on a card, otherwise the looping GIF. */
export function renderWeeklyImage(week: WeeklyAdditions): { format: 'png' | 'gif'; bytes: Buffer } {
  return needsAnimation(week)
    ? { format: 'gif', bytes: renderWeeklyAnimation(week) }
    : { format: 'png', bytes: renderWeeklyCard(week) };
}
