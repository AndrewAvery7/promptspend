/**
 * What each page's share image says: the words and figures, not the pixels.
 *
 * One card served every page until 2026-10-30, so a link to "GPT-5.5 pricing"
 * unfurled on Slack or LinkedIn as the home page's three chips, which are about
 * a different set of models. These specs give the model, provider and comparison
 * pages a card of their own carrying the figures the page leads with. The
 * pixels are drawn at build time by `scripts/lib/share-card-image.ts`; this
 * module stays pure so the choice of figures can be tested here.
 *
 * Every figure comes from the page object the HTML is rendered from, formatted
 * by the same functions, so the card cannot say something the page does not.
 * Nothing here reads the clock: a card changes only when its page's content
 * does, which is what lets the build reuse yesterday's PNG.
 */
import { formatContext, formatDay, formatMoney } from '../engine/format';
import { untilPromoEnds } from '../pricing/promo';
import { ratePhrase } from './figures';
import { formatImagePrice, headlinePrice as imagePrice } from '../images/estimate';
import { formatVideoPrice, headlinePrice as videoPrice } from '../video/estimate';
import type { FamilyPage } from './family-pages';
import { VERDICT_LABEL, type FreeTierPage, type FreeTierPageSet } from './free-tier-pages';
import { imageVerdict, type ImageComparisonPage, type ImageModelPage } from './image-pages';
import type { ComparisonPage, ModelPage, ProviderPage } from './pages';
import { ARTICLE_CATEGORY_LABELS, type WritingPage } from './render';
import { videoVerdict, type VideoComparisonPage, type VideoModelPage } from './video-pages';

/** Colors a chip's figure can take, named for the site's tokens. */
export type ChipTone = 'accent' | 'save' | 'cost' | 'muted';

export interface ShareCardChip {
  /** Small caps label above the figure. */
  label: string;
  /** The figure, drawn in the monospace face. */
  value: string;
  tone: ChipTone;
}

export interface ShareCard {
  /** The page this card belongs to, e.g. `/models/gpt-5-5/`. */
  pagePath: string;
  /** Where the PNG is published, without the cache key, e.g. `/og/models/gpt-5-5.png`. */
  imagePath: string;
  /** One short line above the headline. */
  eyebrow: string;
  headline: string;
  /** Up to two lines under the headline. */
  lines: string[];
  /** Up to three, drawn top to bottom on the right. */
  chips: ShareCardChip[];
  /** The footer line. */
  footer: string;
  /** `og:image:alt`: every figure on the card, as a sentence. */
  alt: string;
}

/** Published share images are this size: the 1.91:1 frame every platform crops to. */
export const SHARE_CARD_WIDTH = 1200;
export const SHARE_CARD_HEIGHT = 630;

function perMonth(dollars: number): string {
  return `${formatMoney(dollars)}/mo`;
}

function range(values: number[]): string {
  if (values.length === 0) return 'n/a';
  const low = Math.min(...values);
  const high = Math.max(...values);
  return low === high ? ratePhrase(low) : `${ratePhrase(low)}–${ratePhrase(high)}`;
}

/** The page path's last segment: `/models/gpt-5-5/` becomes `gpt-5-5`. */
function leaf(path: string): string {
  return path.replace(/\/$/, '').split('/').at(-1) ?? 'page';
}

function footer(lastmod: string): string {
  return `Updated ${formatDay(lastmod)}  ·  open source  ·  no accounts, no ads`;
}

export function modelShareCard(page: ModelPage): ShareCard {
  const { model, effective } = page;
  const input = effective.input === undefined ? 'unpublished' : ratePhrase(effective.input);
  const output = effective.output === undefined ? 'unpublished' : ratePhrase(effective.output);
  const promo = untilPromoEnds(model.pricing, effective);
  const chips = page.examples.slice(0, 3).map((example): ShareCardChip => ({
    label: example.profile.label.toUpperCase(),
    value: perMonth(example.perMonth),
    tone: 'accent',
  }));
  if (chips.length !== 3) throw new Error(`${page.path}: a share card needs three worked examples`);
  const lines = [
    `${input} input  ·  ${output} output per 1M tokens${promo}`,
    `${formatContext(model.contextWindow)} context window${model.status === 'deprecated' ? '  ·  retired by its vendor' : ''}`,
  ];
  const examples = page.examples
    .slice(0, 3)
    .map((example) => `${example.profile.label.toLowerCase()} ${perMonth(example.perMonth)}`)
    .join(', ');
  return {
    pagePath: page.path,
    imagePath: `/og/models/${leaf(page.path)}.png`,
    eyebrow: `${page.providerName}  ·  model pricing`.toUpperCase(),
    headline: model.displayName,
    lines,
    chips,
    footer: footer(page.lastmod),
    alt: `${model.displayName} by ${page.providerName}: ${input} input and ${output} output per 1M tokens${promo}, ${formatContext(model.contextWindow)} context. Monthly cost: ${examples}.`,
  };
}

export function comparisonShareCard(page: ComparisonPage): ShareCard {
  const row = page.rows[0];
  if (!row) throw new Error(`${page.path}: a share card needs a costed workload`);
  const tone = (side: 'left' | 'right'): ChipTone =>
    row.cheaper === 'tie' ? 'muted' : row.cheaper === side ? 'save' : 'cost';
  const gap =
    row.cheaper === 'tie'
      ? 'the same'
      : row.multiple >= 1.5
        ? `${Number(row.multiple.toFixed(row.multiple < 10 ? 1 : 0))}× gap`
        : `${perMonth(row.difference)}`;
  const left = page.left.displayName;
  const right = page.right.displayName;
  return {
    pagePath: page.path,
    imagePath: `/og/compare/${leaf(page.path)}.png`,
    eyebrow: 'PRICE COMPARISON',
    headline: `${left} vs ${right}`,
    lines: [page.verdict, `${row.profile.label}: ${row.profile.summary}.`],
    chips: [
      { label: left.toUpperCase(), value: perMonth(row.left), tone: tone('left') },
      { label: right.toUpperCase(), value: perMonth(row.right), tone: tone('right') },
      { label: 'DIFFERENCE', value: gap, tone: 'muted' },
    ],
    footer: footer(page.lastmod),
    alt: `${left} vs ${right}. ${page.verdict} ${row.profile.label}, ${row.profile.summary}: ${left} ${perMonth(row.left)}, ${right} ${perMonth(row.right)}.`,
  };
}

export function providerShareCard(page: ProviderPage): ShareCard {
  // Current models only: a retired model's last rate is not something a reader
  // can buy, so it should not set the range the card advertises.
  const live = page.models.filter((entry) => entry.model.status !== 'deprecated');
  const priced = live.length > 0 ? live : page.models;
  const inputs = priced.flatMap((entry) =>
    entry.effective.input === undefined ? [] : [entry.effective.input],
  );
  const outputs = priced.flatMap((entry) =>
    entry.effective.output === undefined ? [] : [entry.effective.output],
  );
  const count = page.models.length;
  const models = `${count} model${count === 1 ? '' : 's'}`;
  const cheapest = page.cheapest?.displayName;
  return {
    pagePath: page.path,
    imagePath: `/og/providers/${leaf(page.path)}.png`,
    eyebrow: 'PROVIDER PRICING',
    headline: page.heading,
    lines: [
      `${models} tracked  ·  headquartered in ${page.provider.country}`,
      ...(cheapest ? [`Cheapest on a blended rate: ${cheapest}`] : []),
    ],
    chips: [
      { label: 'MODELS TRACKED', value: String(count), tone: 'accent' },
      { label: 'INPUT, PER 1M', value: range(inputs), tone: 'accent' },
      { label: 'OUTPUT, PER 1M', value: range(outputs), tone: 'accent' },
    ],
    footer: footer(page.lastmod),
    alt: `${page.heading}: ${models} tracked. Input ${range(inputs)} and output ${range(outputs)} per 1M tokens${cheapest ? `; cheapest on a blended rate is ${cheapest}` : ''}.`,
  };
}

/** A family's plain name: what each member costs, the way the page's table lists them. */
export function familyShareCard(page: FamilyPage): ShareCard {
  const chips = page.members.slice(0, 3).map((member): ShareCardChip => ({
    label: member.model.displayName.toUpperCase(),
    value: `${ratePhrase(member.effective.input)} / ${ratePhrase(member.effective.output)}`,
    tone: 'accent',
  }));
  return {
    pagePath: page.path,
    imagePath: `/og/models/${leaf(page.path)}.png`,
    eyebrow: `${page.target.providerName}  ·  model family`.toUpperCase(),
    headline: page.heading,
    lines: [page.answer],
    chips,
    footer: footer(page.lastmod),
    alt: `${page.heading}. ${page.answer} Input and output per 1M tokens: ${chips.map((chip) => `${chip.label} ${chip.value}`).join(', ')}.`,
  };
}

/** Three quantities of one priced thing, for the image and video cards. */
function quantities(rows: [label: string, value: string][]): ShareCardChip[] {
  return rows.map(([label, value]) => ({ label, value, tone: 'accent' as const }));
}

export function imageModelShareCard(page: ImageModelPage): ShareCard {
  const price = imagePrice(page.model);
  const size = price.size === 'any' ? 'any size' : `${price.size} size`;
  const per = (images: number): string => formatImagePrice(price.usd * images);
  return {
    pagePath: page.path,
    imagePath: `/og/images/${leaf(page.path)}.png`,
    eyebrow: `${page.provider.name}  ·  image model pricing`.toUpperCase(),
    headline: page.model.displayName,
    lines: [
      `${per(1)} per image at ${size}`,
      `Read on ${page.provider.name}'s own pricing page, ${formatDay(page.model.provenance.lastVerified)}`,
    ],
    chips: quantities([
      ['PER IMAGE', per(1)],
      ['1,000 IMAGES', per(1_000)],
      ['10,000 IMAGES', per(10_000)],
    ]),
    footer: footer(page.lastmod),
    alt: `${page.model.displayName} by ${page.provider.name}: ${per(1)} per image at ${size}, ${per(1_000)} for 1,000 images.`,
  };
}

export function videoModelShareCard(page: VideoModelPage): ShareCard {
  const price = videoPrice(page.model);
  const at = price.resolution === 'any' ? 'any resolution' : price.resolution;
  const sound = price.audio === 'on' ? ', with sound' : price.audio === 'off' ? ', silent' : '';
  const per = (seconds: number): string => formatVideoPrice(price.usdPerSecond * seconds);
  return {
    pagePath: page.path,
    imagePath: `/og/video/${leaf(page.path)}.png`,
    eyebrow: `${page.provider.name}  ·  video model pricing`.toUpperCase(),
    headline: page.model.displayName,
    lines: [
      `${per(1)} per second of video at ${at}${sound}`,
      `Read on ${page.provider.name}'s own pricing page, ${formatDay(page.model.provenance.lastVerified)}`,
    ],
    chips: quantities([
      ['PER SECOND', per(1)],
      ['8-SECOND CLIP', per(8)],
      ['100 SUCH CLIPS', per(800)],
    ]),
    footer: footer(page.lastmod),
    alt: `${page.model.displayName} by ${page.provider.name}: ${per(1)} per second of video at ${at}${sound}, ${per(8)} for an 8-second clip.`,
  };
}

/** Two prices of the same unit, side by side. */
function pairCard(
  pagePath: string,
  section: string,
  names: [string, string],
  prices: [number, number],
  write: (usd: number) => string,
  verdict: string,
  lastmod: string,
): ShareCard {
  const tone = (mine: number, theirs: number): ChipTone =>
    mine === theirs ? 'muted' : mine < theirs ? 'save' : 'cost';
  return {
    pagePath,
    imagePath: `/og/${section}/compare/${leaf(pagePath)}.png`,
    eyebrow: 'PRICE COMPARISON',
    headline: `${names[0]} vs ${names[1]}`,
    lines: [verdict],
    chips: [
      { label: names[0].toUpperCase(), value: write(prices[0]), tone: tone(prices[0], prices[1]) },
      { label: names[1].toUpperCase(), value: write(prices[1]), tone: tone(prices[1], prices[0]) },
    ],
    footer: footer(lastmod),
    alt: `${names[0]} vs ${names[1]}. ${verdict}`,
  };
}

export function imageComparisonShareCard(pair: ImageComparisonPage): ShareCard {
  return pairCard(
    pair.path,
    'images',
    [pair.a.model.displayName, pair.b.model.displayName],
    [imagePrice(pair.a.model).usd, imagePrice(pair.b.model).usd],
    formatImagePrice,
    imageVerdict(pair),
    pair.lastmod,
  );
}

export function videoComparisonShareCard(pair: VideoComparisonPage): ShareCard {
  return pairCard(
    pair.path,
    'video',
    [pair.a.model.displayName, pair.b.model.displayName],
    [videoPrice(pair.a.model).usdPerSecond, videoPrice(pair.b.model).usdPerSecond],
    formatVideoPrice,
    videoVerdict(pair),
    pair.lastmod,
  );
}

const CARD_NEEDED = { yes: 'Yes', no: 'No', unclear: 'Not stated' } as const;
const TRAINS = { yes: 'Yes', no: 'No', 'opt-out': 'Unless you opt out', unclear: 'Not stated' } as const;

/** One provider's free tier: the verdict, what is free, and when that was last read. */
export function freeTierShareCard(page: FreeTierPage): ShareCard {
  const { record } = page;
  const verdict = VERDICT_LABEL[record.verdict];
  const checked = page.facts.map((fact) => fact.check.lastConfirmed).reduce((a, b) => (b > a ? b : a), '');
  const chips: ShareCardChip[] = [
    { label: 'FREE TIER', value: verdict, tone: record.verdict === 'none' ? 'cost' : 'save' },
    { label: 'CARD NEEDED', value: CARD_NEEDED[record.card], tone: 'muted' },
    { label: 'TRAINS ON YOUR DATA', value: TRAINS[record.training], tone: 'muted' },
  ];
  return {
    pagePath: page.path,
    imagePath: `/og/free-tiers/${page.providerId}.png`,
    eyebrow: `${page.provider.name}  ·  free tier`.toUpperCase(),
    headline: page.heading,
    lines: [record.whatsFree],
    chips,
    footer: checked
      ? `Checked ${formatDay(checked)}  ·  open source  ·  no accounts, no ads`
      : footer(page.lastmod),
    alt: `${page.heading}: ${verdict}. ${record.whatsFree}. Card needed: ${CARD_NEEDED[record.card]}.`,
  };
}

/** The free-tier list: how many providers give each answer. */
export function freeTierIndexShareCard(set: FreeTierPageSet): ShareCard {
  const count = (verdict: FreeTierPage['record']['verdict']): string =>
    String(set.pages.filter((page) => page.record.verdict === verdict).length);
  return {
    pagePath: set.index.path,
    imagePath: '/og/free-tiers.png',
    eyebrow: 'FREE LLM APIS',
    headline: set.index.heading,
    lines: [`${set.pages.length} providers, each fact quoted from the provider's own pages`],
    chips: [
      { label: 'ONGOING FREE TIER', value: count('ongoing'), tone: 'save' },
      { label: 'ONE-TIME CREDIT', value: count('one-time'), tone: 'accent' },
      { label: 'NO FREE TIER', value: count('none'), tone: 'muted' },
    ],
    footer: footer(set.index.lastmod),
    alt: `${set.index.heading}: ${set.pages.length} providers. ${count('ongoing')} have an ongoing free tier, ${count('one-time')} give a one-time credit and ${count('none')} have none.`,
  };
}

/** An article with no cover of its own. */
export function articleShareCard(page: WritingPage): ShareCard {
  return {
    pagePath: page.path,
    imagePath: `/og/writing/${leaf(page.path)}.png`,
    eyebrow: (page.category ? ARTICLE_CATEGORY_LABELS[page.category] : 'Article').toUpperCase(),
    headline: page.heading,
    lines: [page.description],
    chips: [
      { label: 'PUBLISHED', value: formatDay(page.publishedDate), tone: 'accent' },
      ...(page.updatedDate && page.updatedDate !== page.publishedDate
        ? [{ label: 'UPDATED', value: formatDay(page.updatedDate), tone: 'muted' as const }]
        : []),
    ],
    footer: 'promptspend.com  ·  open source  ·  no accounts, no ads',
    alt: `${page.heading}. ${page.description}`,
  };
}
