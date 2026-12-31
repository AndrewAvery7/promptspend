/**
 * `feed.xml` — an Atom feed of price news, built from the published price
 * history (`/data/price-history.json`, the same table as the published price-history dataset).
 *
 * It used to be filtered from `docs/pricing-changelog.md`, and that is the
 * reason it is not any more. The changelog's "Price" lines include rates
 * PromptSpend merely started recording ("cacheWrite — → 12.5"), so a feed of
 * them overstated how often vendors reprice. The history classifies every
 * move: a `price` is the vendor's number changing, a `correction` is
 * PromptSpend's own mistake or its fix, and `coverage` is a
 * rate we began or stopped recording. Only the first is a change to anyone's
 * bill, and the feed says which is which instead of counting them together.
 *
 * Coverage rows are left out: nobody's invoice moved. One entry per UTC day
 * with at least one remaining change. Entry ids are tag URIs keyed on the date,
 * so a rebuild yields the same feed and a reader never sees an old day twice.
 *
 * New image and video models are listed apart from the text ones, each with its
 * own unit: they come from their own catalogs (./media-additions.ts). Their price
 * changes, corrections and retirements come from ./media-changes.ts.
 */
import type { HistoryRow, PriceHistory } from '../pricing/history';
import { inBrackets } from './figures';
import type { MediaAddition } from './media-additions';
import {
  departurePhrase,
  isPriceMove,
  promotionPhrase,
  type MediaChange,
  type MediaDeparture,
  type MediaPriceMove,
  type MediaPromotion,
} from './media-change';
import { escapeHtml } from './render';

interface Model {
  id: string;
  name: string;
}

export interface FeedDay {
  date: string;
  added: (Model & { input?: string; output?: string })[];
  /** Image and video models, priced per image or per second. */
  addedMedia: MediaAddition[];
  removed: Model[];
  /** The vendor's rate moved. */
  repriced: HistoryRow[];
  /** PromptSpend's own record was wrong; the rate did not move. */
  corrected: HistoryRow[];
  /** The same three for image and video models, each price with its own unit. */
  repricedMedia: MediaPriceMove[];
  correctedMedia: MediaPriceMove[];
  removedMedia: MediaDeparture[];
  /** Image and video discounts that started, changed, were extended or ended. */
  promotedMedia: MediaPromotion[];
}

/** Days with news, oldest first. */
export function newsworthyDays(
  history: PriceHistory,
  media: readonly MediaAddition[] = [],
  mediaChanges: readonly MediaChange[] = [],
): FeedDay[] {
  const days = new Map<string, FeedDay>();
  const day = (date: string): FeedDay => {
    let d = days.get(date);
    if (!d) {
      d = {
        date,
        added: [],
        addedMedia: [],
        removed: [],
        repriced: [],
        corrected: [],
        repricedMedia: [],
        correctedMedia: [],
        removedMedia: [],
        promotedMedia: [],
      };
      days.set(date, d);
    }
    return d;
  };

  for (const row of history.rows) {
    if (row.change === 'price') day(row.date).repriced.push(row);
    else if (row.change === 'correction') day(row.date).corrected.push(row);
    else if (row.change === 'listed' || row.change === 'delisted') {
      const d = day(row.date);
      const list = row.change === 'listed' ? d.added : d.removed;
      let entry = list.find((m) => m.id === row.model_id) as
        (Model & { input?: string; output?: string }) | undefined;
      if (!entry) {
        entry = { id: row.model_id, name: row.model_name };
        list.push(entry);
      }
      if (row.change === 'listed' && row.field === 'input') entry.input = row.new_value;
      if (row.change === 'listed' && row.field === 'output') entry.output = row.new_value;
    }
  }

  for (const model of media) day(model.date).addedMedia.push(model);
  for (const change of mediaChanges) {
    const d = day(change.date);
    if (change.type === 'promotion') d.promotedMedia.push(change);
    else if (!isPriceMove(change)) d.removedMedia.push(change);
    else if (change.type === 'price') d.repricedMedia.push(change);
    else d.correctedMedia.push(change);
  }

  // A day is only made when something is put in it.
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function title(d: FeedDay): string {
  const parts: string[] = [];
  if (d.repriced.length) parts.push(plural(d.repriced.length, 'price change', 'price changes'));
  if (d.corrected.length) parts.push(plural(d.corrected.length, 'correction', 'corrections'));
  if (d.added.length) parts.push(plural(d.added.length, 'model added', 'models added'));
  for (const kind of ['image', 'video'] as const) {
    const count = d.addedMedia.filter((m) => m.kind === kind).length;
    if (count) parts.push(plural(count, `${kind} model added`, `${kind} models added`));
    const say = (list: { kind: string }[], one: string, many: string): void => {
      const n = list.filter((m) => m.kind === kind).length;
      if (n) parts.push(plural(n, `${kind} ${one}`, `${kind} ${many}`));
    };
    say(d.repricedMedia, 'price change', 'price changes');
    say(d.correctedMedia, 'price correction', 'price corrections');
    say(d.promotedMedia, 'promotion update', 'promotion updates');
    say(
      d.removedMedia.filter((m) => m.type === 'retired'),
      'model retired',
      'models retired',
    );
    say(
      d.removedMedia.filter((m) => m.type === 'removed'),
      'model removed',
      'models removed',
    );
  }
  if (d.removed.length) parts.push(plural(d.removed.length, 'model removed', 'models removed'));
  const textNews = d.repriced.length + d.corrected.length + d.added.length + d.removed.length > 0;
  return `${textNews ? 'LLM' : 'AI model'} pricing, ${d.date}: ${parts.join(', ')}`;
}

function value(raw: string, unit: string): string {
  if (raw === '') return 'not recorded';
  return unit.startsWith('USD') ? `$${raw}` : raw;
}

function move(row: HistoryRow): string {
  return (
    `<li><code>${escapeHtml(row.model_id)}</code> ${escapeHtml(row.field)}: ` +
    `${escapeHtml(value(row.old_value, row.unit))} → ${escapeHtml(value(row.new_value, row.unit))}</li>`
  );
}

function mediaName(m: MediaChange, siteUrl: string): string {
  const name = m.path
    ? `<a href="${escapeHtml(`${siteUrl}${m.path}`)}">${escapeHtml(m.name)}</a>`
    : escapeHtml(m.name);
  return `${name} (${escapeHtml(inBrackets(m.vendor))}), ${m.kind} model`;
}

function section(heading: string, items: string[]): string {
  return items.length ? `<p><strong>${heading}</strong></p><ul>${items.join('')}</ul>` : '';
}

function mediaMove(m: MediaPriceMove, siteUrl: string): string {
  return `<li>${mediaName(m, siteUrl)}, ${escapeHtml(m.rate)}: ${escapeHtml(m.fromText)} → ${escapeHtml(m.toText)}</li>`;
}

function body(d: FeedDay, siteUrl: string): string {
  const anyMedia =
    d.addedMedia.length +
      d.repricedMedia.length +
      d.correctedMedia.length +
      d.promotedMedia.length +
      d.removedMedia.length >
    0;
  return (
    section('Price changes — the vendor’s rate moved', d.repriced.map(move)) +
    section(
      'Corrections — PromptSpend’s own record was wrong; the vendor’s rate did not move',
      d.corrected.map(move),
    ) +
    section(
      'Models added',
      d.added.map(
        (m) =>
          `<li><code>${escapeHtml(m.id)}</code> ${escapeHtml(m.name)}` +
          (m.input && m.output ? ` ($${escapeHtml(m.input)} in / $${escapeHtml(m.output)} out per 1M)` : '') +
          '</li>',
      ),
    ) +
    section(
      'Image and video models added',
      d.addedMedia.map(
        (m) =>
          `<li><a href="${escapeHtml(`${siteUrl}${m.path}`)}">${escapeHtml(m.name)}</a> (${escapeHtml(inBrackets(m.vendor))}), ${m.kind} model, ${escapeHtml(m.price)}</li>`,
      ),
    ) +
    section(
      'Image and video price changes — the vendor’s price moved',
      d.repricedMedia.map((m) => mediaMove(m, siteUrl)),
    ) +
    section(
      'Image and video corrections — PromptSpend’s own record was wrong; the vendor’s price did not move',
      d.correctedMedia.map((m) => mediaMove(m, siteUrl)),
    ) +
    section(
      'Image and video promotions — a discount on the standard price, which did not move',
      d.promotedMedia.map((m) => `<li>${mediaName(m, siteUrl)}, ${escapeHtml(promotionPhrase(m))}</li>`),
    ) +
    section(
      'Image and video models retired or removed',
      d.removedMedia.map((m) => `<li>${mediaName(m, siteUrl)}, ${escapeHtml(departurePhrase(m))}</li>`),
    ) +
    section(
      'Models removed',
      d.removed.map((m) => `<li><code>${escapeHtml(m.id)}</code> ${escapeHtml(m.name)}</li>`),
    ) +
    `<p>${anyMedia ? 'Text model rates' : 'Rates'} are USD per 1M tokens. Current prices, with their sources: <a href="${siteUrl}/models/">${siteUrl}/models/</a>. ` +
    `Every row, with the commit that published it: <a href="${siteUrl}/data/price-history.csv">${siteUrl}/data/price-history.csv</a></p>`
  );
}

export function renderFeed(
  history: PriceHistory,
  siteUrl: string,
  media: readonly MediaAddition[] = [],
  mediaChanges: readonly MediaChange[] = [],
  limit = 50,
): string {
  const days = newsworthyDays(history, media, mediaChanges).slice(-limit).reverse();
  const updated = days[0] ? `${days[0].date}T12:00:00Z` : `${history.firstDate}T12:00:00Z`;
  const entries = days
    .map(
      (d) => `  <entry>
    <id>tag:promptspend.com,${d.date}:pricing-changes</id>
    <title>${escapeHtml(title(d))}</title>
    <updated>${d.date}T12:00:00Z</updated>
    <link rel="alternate" type="text/html" href="${escapeHtml(`${siteUrl}/changes/#${d.date}`)}" />
    <content type="html">${escapeHtml(body(d, siteUrl))}</content>
  </entry>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escapeHtml(`${siteUrl}/feed.xml`)}</id>
  <title>PromptSpend — new LLM models and price changes</title>
  <subtitle>New models and price changes, as the daily check publishes them, with corrections labeled apart from real repricing.</subtitle>
  <link rel="self" type="application/atom+xml" href="${escapeHtml(`${siteUrl}/feed.xml`)}" />
  <link rel="alternate" type="text/html" href="${escapeHtml(`${siteUrl}/`)}" />
  <updated>${updated}</updated>
  <author><name>PromptSpend</name><uri>${escapeHtml(`${siteUrl}/`)}</uri></author>
${entries}
</feed>
`;
}
