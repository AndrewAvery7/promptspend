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
 * The caption ends the way every Briopost-made post on Andrew's LinkedIn must:
 * `#Briopost` among the hashtags, then a last line naming Briopost. Pure apart
 * from reading the fonts, so the same week always draws the same image.
 */
import type { PricingCatalog } from '../../src/lib/pricing/types';
import { modelSlug } from '../../src/lib/seo/slug';
import { Canvas, measureText, roundedRect } from './raster';
import { THEME, fit, fonts, markPolygons, printable } from './share-card-image';

const SITE = 'https://promptspend.com';
export const BRIOPOST_LINE = 'Created and posted with Briopost: https://briopost.com';
export const HASHTAGS = '#AI #LLM #AIPricing #PromptSpend #Briopost';

export interface WeekAddition {
  id: string;
  name: string;
  vendor: string;
  input: number;
  output: number;
  url: string;
}

export interface WeeklyAdditions {
  weekStart: string;
  weekEnd: string;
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

export function weeklyAdditions(args: {
  today: string;
  changelog: string;
  catalog: PricingCatalog;
}): WeeklyAdditions {
  const { weekStart, weekEnd } = previousWeek(args.today);
  // "Alibaba (Qwen)" reads badly inside the post's own brackets; the company name is enough.
  const vendors = new Map(
    args.catalog.providers.map((provider) => [provider.id, provider.name.replace(/\s*\(.*\)$/, '')]),
  );
  const byId = new Map(args.catalog.models.map((model) => [model.id, model]));
  const seen = new Set<string>();
  const models: WeekAddition[] = [];
  for (const { date, id } of addedByDate(args.changelog)) {
    if (date < weekStart || date > weekEnd || seen.has(id)) continue;
    const model = byId.get(id);
    if (!model || model.status === 'deprecated') continue;
    seen.add(id);
    models.push({
      id,
      name: model.displayName,
      vendor: vendors.get(model.providerId) ?? model.providerId,
      input: model.pricing.input,
      output: model.pricing.output,
      url: `${SITE}/models/${modelSlug(id)}/`,
    });
  }
  models.sort(
    (a, b) => a.vendor.localeCompare(b.vendor) || a.name.localeCompare(b.name, 'en', { numeric: true }),
  );
  return { weekStart, weekEnd, models };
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

const MAX_LISTED = 12;

export function caption(week: WeeklyAdditions): string {
  const count = week.models.length;
  const head =
    count === 1
      ? `One new model on PromptSpend last week (${weekLabel(week)}):`
      : `${count} new models on PromptSpend last week (${weekLabel(week)}):`;
  const listed = week.models
    .slice(0, MAX_LISTED)
    .map(
      (model) =>
        `• ${model.name} (${model.vendor}): ${dollars(model.input)} in / ${dollars(model.output)} out per 1M tokens`,
    );
  if (count > MAX_LISTED) listed.push(`• and ${count - MAX_LISTED} more: ${SITE}/changes/`);
  return [
    head,
    '',
    ...listed,
    '',
    `Every price on PromptSpend links to the maker's own page and shows when it was last confirmed. Compare them all at ${SITE}/models/`,
    '',
    HASHTAGS,
    BRIOPOST_LINE,
  ].join('\n');
}

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 1500;
const MAX_ROWS = 8;

/** The 4:5 image: the PromptSpend mark, a headline, and one row per model. */
export function renderWeeklyCard(week: WeeklyAdditions): Buffer {
  const f = fonts();
  const pad = 60;
  const inner = pad + 56;
  const right = CARD_WIDTH - inner;
  const canvas = new Canvas(CARD_WIDTH, CARD_HEIGHT, THEME.bg);
  canvas.fill([roundedRect(pad, pad, CARD_WIDTH - pad * 2, CARD_HEIGHT - pad * 2, 28)], THEME.border);
  canvas.fill(
    [roundedRect(pad + 2, pad + 2, CARD_WIDTH - pad * 2 - 4, CARD_HEIGHT - pad * 2 - 4, 26)],
    THEME.surface,
  );

  const mark = 60;
  canvas.fill(markPolygons(inner, inner, mark), THEME.accent);
  const wordSize = 42;
  const baseline = inner + mark / 2 + wordSize * 0.36;
  const prompt = canvas.text(f.display, wordSize, inner + mark + 18, baseline, 'Prompt', THEME.ink);
  canvas.text(f.display, wordSize, inner + mark + 18 + prompt, baseline, 'Spend', THEME.accent);

  let y = inner + mark + 92;
  canvas.text(f.label, 22, inner, y, 'ADDED LAST WEEK', THEME.accent);
  const count = week.models.length;
  const headline = count === 1 ? 'One new model' : `${count} new models`;
  y += 86;
  canvas.text(f.display, 78, inner, y, printable(f.display, headline), THEME.ink);
  y += 54;
  canvas.text(
    f.body,
    26,
    inner,
    y,
    printable(f.body, `Added ${weekLabel(week)} | per 1M tokens, in / out`),
    THEME.muted,
  );

  y += 44;
  const rowH = 104;
  const shown = week.models.slice(0, MAX_ROWS);
  for (const model of shown) {
    canvas.fill([roundedRect(inner, y, right - inner, 2, 1)], THEME.border);
    const price = `${dollars(model.input)} / ${dollars(model.output)}`;
    const priceW = measureText(f.mono, 30, price);
    canvas.text(f.mono, 30, right - priceW, y + 62, price, THEME.ink);
    const nameW = right - inner - priceW - 32;
    canvas.text(
      f.label,
      32,
      inner,
      y + 50,
      fit(f.label, 32, printable(f.label, model.name), nameW),
      THEME.ink,
    );
    canvas.text(
      f.body,
      22,
      inner,
      y + 84,
      fit(f.body, 22, printable(f.body, model.vendor), nameW),
      THEME.muted,
    );
    y += rowH;
  }
  canvas.fill([roundedRect(inner, y, right - inner, 2, 1)], THEME.border);
  if (count > MAX_ROWS) {
    canvas.text(
      f.label,
      26,
      inner,
      y + 52,
      `+ ${count - MAX_ROWS} more at promptspend.com/changes`,
      THEME.accent,
    );
  }

  const footerY = CARD_HEIGHT - pad - 56;
  canvas.text(
    f.body,
    24,
    inner,
    footerY,
    printable(f.body, 'promptspend.com | every price links to its source'),
    THEME.muted,
  );
  return canvas.png();
}
