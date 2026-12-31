/**
 * The change set the pricing pipeline hands us, and the vocabulary for talking
 * about it.
 *
 * This is a contract with `scripts/notify-alerts.ts` in the main repository.
 * The worker validates rather than trusts: the payload arrives over the network
 * from a CI job, and a malformed one should be a 400 with a reason, not a
 * half-sent fan-out.
 */

export type ChangeKind = 'added' | 'removed' | 'price' | 'promotion' | 'flagged';

export interface Rates {
  input: number;
  output: number;
}

/**
 * What a promotion has to do with a change. The first three come with a price
 * that moved (kind `price`); `extended` is news about one that has not (kind
 * `promotion`).
 */
export type PromotionEvent = 'started' | 'ended' | 'changed' | 'extended';

export interface PromotionNote {
  event: PromotionEvent;
  /** The promotion's last day, `YYYY-MM-DD`. */
  until?: string;
  /** What the model costs without the promotion. */
  standard?: Rates;
  /**
   * For one that ended: the day after its end on which the vendor's own page was
   * read and showed the standard price. Absent when only the stated date says so.
   */
  checkedOn?: string;
}

/** One image or video rate that moved: what it is for, with its unit, and both prices as printed. */
export interface MediaMove {
  rate: string;
  from: number;
  to: number;
  fromText: string;
  toText: string;
}

/**
 * What is said about an image or video model. Its unit is an image or a second
 * of video, so it has no `before`/`after` rates; the figures arrive in words.
 */
export interface MediaNews {
  section: 'image' | 'video';
  /** For a new model: "from $0.012 per image". */
  price?: string;
  moves?: MediaMove[];
  /** PromptSpend's own record was wrong; the vendor's price did not move. */
  correction?: true;
  /** For a promotion: whole percent off the standard price. */
  off?: number;
  /** For kind `removed`: the vendor is ending it, or it is off the list. */
  departure?: 'retired' | 'removed';
  shutdownDate?: string;
}

export interface PriceChange {
  modelId: string;
  displayName: string;
  provider: string;
  kind: ChangeKind;
  before?: Rates;
  after?: Rates;
  promotion?: PromotionNote;
  /** On image and video models only. */
  media?: MediaNews;
  note?: string;
}

export interface ChangeSet {
  /** Deterministic in the catalog contents, so a retried notify is idempotent. */
  eventId: string;
  generatedAt: string;
  changes: PriceChange[];
  /** The starting point the changes are measured from. The same news from the same start is a repeat. */
  since?: string;
}

const KINDS: ChangeKind[] = ['added', 'removed', 'price', 'promotion', 'flagged'];
const PROMOTION_EVENTS: PromotionEvent[] = ['started', 'ended', 'changed', 'extended'];
const MAX_CHANGES = 200;

function isRates(value: unknown): value is Rates {
  if (typeof value !== 'object' || value === null) return false;
  const rates = value as Partial<Rates>;
  return (
    typeof rates.input === 'number' &&
    Number.isFinite(rates.input) &&
    rates.input >= 0 &&
    typeof rates.output === 'number' &&
    Number.isFinite(rates.output) &&
    rates.output >= 0
  );
}

const isDayOrAbsent = (value: unknown): boolean =>
  value === undefined || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value));

function isPromotionNote(value: unknown): value is PromotionNote {
  if (typeof value !== 'object' || value === null) return false;
  const note = value as Partial<PromotionNote>;
  return (
    PROMOTION_EVENTS.includes(note.event as PromotionEvent) &&
    isDayOrAbsent(note.until) &&
    isDayOrAbsent(note.checkedOn) &&
    (note.standard === undefined || isRates(note.standard))
  );
}

const isWords = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 120;

function isMediaMove(value: unknown): value is MediaMove {
  if (typeof value !== 'object' || value === null) return false;
  const move = value as Partial<MediaMove>;
  return (
    [move.rate, move.fromText, move.toText].every(isWords) &&
    [move.from, move.to].every((usd) => typeof usd === 'number' && Number.isFinite(usd) && usd >= 0)
  );
}

/** Whether an image or video change says everything its kind needs, and nothing malformed. */
function isMediaNews(value: unknown, kind: ChangeKind | undefined): value is MediaNews {
  if (typeof value !== 'object' || value === null) return false;
  const media = value as Partial<MediaNews>;
  if (media.section !== 'image' && media.section !== 'video') return false;
  if (!isDayOrAbsent(media.shutdownDate)) return false;
  switch (kind) {
    case 'added':
      return isWords(media.price);
    case 'price':
      return Array.isArray(media.moves) && media.moves.length > 0 && media.moves.every(isMediaMove);
    case 'promotion':
      return typeof media.off === 'number' && media.off >= 0 && media.off <= 100;
    case 'removed':
      return media.departure === 'retired' || media.departure === 'removed';
    default:
      return false;
  }
}

/** Returns a list of problems; empty means the payload is usable. */
export function validateChangeSet(value: unknown): string[] {
  const errors: string[] = [];
  if (typeof value !== 'object' || value === null) return ['payload is not an object'];
  const set = value as Partial<ChangeSet>;

  if (typeof set.eventId !== 'string' || !/^[\w-]{8,128}$/.test(set.eventId)) {
    errors.push('eventId must be 8–128 characters of [A-Za-z0-9_-]');
  }
  if (typeof set.generatedAt !== 'string' || Number.isNaN(Date.parse(set.generatedAt))) {
    errors.push('generatedAt must be an ISO timestamp');
  }
  if (set.since !== undefined && (typeof set.since !== 'string' || !/^[\w-]{1,64}$/.test(set.since))) {
    errors.push('since must be 1–64 characters of [A-Za-z0-9_-]');
  }
  if (!Array.isArray(set.changes)) return [...errors, 'changes must be an array'];
  if (set.changes.length === 0) errors.push('changes must not be empty');
  if (set.changes.length > MAX_CHANGES) errors.push(`changes must hold at most ${MAX_CHANGES} entries`);

  set.changes.slice(0, MAX_CHANGES).forEach((change, index) => {
    const label = `changes[${index}]`;
    if (typeof change?.modelId !== 'string' || !/^[\w.:-]{1,128}$/.test(change.modelId)) {
      errors.push(`${label}.modelId must be a slug`);
    }
    if (typeof change?.displayName !== 'string' || change.displayName.length === 0) {
      errors.push(`${label}.displayName is required`);
    }
    if (typeof change?.provider !== 'string' || change.provider.length === 0) {
      errors.push(`${label}.provider is required`);
    }
    if (!KINDS.includes(change?.kind)) errors.push(`${label}.kind must be one of ${KINDS.join(', ')}`);
    const media = change?.media !== undefined;
    if (media && !isMediaNews(change.media, change.kind)) errors.push(`${label}.media is malformed`);
    if (!media && change?.kind === 'price' && (!isRates(change.before) || !isRates(change.after))) {
      errors.push(`${label} is a price change but is missing valid before/after rates`);
    }
    if (change?.kind === 'promotion' && (!change.promotion || (!media && !isRates(change.after)))) {
      errors.push(`${label} is about a promotion but does not say which, or at what rates`);
    }
    if (change?.promotion !== undefined && !isPromotionNote(change.promotion)) {
      errors.push(`${label}.promotion is malformed`);
    }
    if (change?.before !== undefined && !isRates(change.before)) errors.push(`${label}.before is malformed`);
    if (change?.after !== undefined && !isRates(change.after)) errors.push(`${label}.after is malformed`);
  });

  return errors;
}

/** What makes two changes the same news. How it was checked is not part of it. */
const newsKey = ({ modelId, kind, before, after, promotion, media }: PriceChange): string =>
  JSON.stringify([
    modelId,
    kind,
    before?.input,
    before?.output,
    after?.input,
    after?.output,
    promotion?.event,
    promotion?.until,
    media,
  ]);

/**
 * The set without what earlier sets from the same starting point already said.
 *
 * A run that handed over its news and then failed is not a starting point for
 * the next one, which therefore finds the same news again, perhaps with more.
 */
export function withoutRepeats(set: ChangeSet, earlier: ChangeSet[]): ChangeSet {
  const told = new Set(earlier.flatMap((one) => one.changes.map(newsKey)));
  return { ...set, changes: set.changes.filter((change) => !told.has(newsKey(change))) };
}

export function changedModelIds(set: ChangeSet): string[] {
  return [...new Set(set.changes.map((change) => change.modelId))];
}

/**
 * Percentage move, or null when there is no meaningful base to compare against.
 *
 * A model going from free to paid is a real and important change, but it is not
 * "+∞%" — the UI says "was free" instead, and this returning null is what makes
 * it do so.
 */
export function percentChange(before: number, after: number): number | null {
  if (before === 0) return null;
  return ((after - before) / before) * 100;
}

export function formatRate(dollarsPerMillion: number): string {
  if (dollarsPerMillion === 0) return 'free';
  const decimals = dollarsPerMillion < 1 ? 3 : 2;
  return `$${dollarsPerMillion.toFixed(decimals).replace(/\.?0+$/, '')}/M`;
}

/** Dollars the way a price list prints them: `$0.75`, `$1.50`, `$1.2505`, `$15`. */
export function formatDollars(amount: number): string {
  if (amount === 0) return 'free';
  if (Number.isInteger(amount)) return `$${amount}`;
  const exact = amount.toFixed(6).replace(/0+$/, '');
  const decimals = exact.length - exact.indexOf('.') - 1;
  return `$${amount.toFixed(Math.max(2, decimals))}`;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** `2026-12-31` or a full timestamp as "December 31", read in UTC. */
export function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'today';
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

const SIDES = ['input', 'output'] as const;

/** "Input $0.75 → $1.50, output $3.75 → $7.50 per 1M tokens" */
function movedRates(before: Rates, after: Rates): string {
  const parts = SIDES.filter((side) => before[side] !== after[side]).map(
    (side) => `${side} ${formatDollars(before[side])} → ${formatDollars(after[side])}`,
  );
  return `${capitalize(parts.join(', '))} per 1M tokens`;
}

function standingRates(rates: Rates): string {
  return `${formatDollars(rates.input)} input, ${formatDollars(rates.output)} output per 1M tokens`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const on = (day: string | undefined): string => (day ? ` ${formatDay(day)}` : '');
const through = (day: string | undefined): string => (day ? ` through ${formatDay(day)}` : '');

/** "promotion ended December 31" and its siblings. */
function promotionPhrase(note: PromotionNote): string {
  switch (note.event) {
    case 'started':
      return `promotion${through(note.until)}`;
    case 'ended':
      return `promotion ended${on(note.until)}`;
    case 'changed':
      return `promotional price changed${note.until ? `, runs${through(note.until)}` : ''}`;
    case 'extended':
      return `promotion extended${through(note.until)}`;
  }
}

/** What happens to the price once a promotion that is still running is over. */
function promotionAfterwards(note: PromotionNote | undefined): string {
  if (!note?.standard || note.event === 'ended') return '';
  return ` Then ${standingRates(note.standard)}, unless it is extended.`;
}

/**
 * A one-line human summary of a single change.
 *
 * Shared by the push notification body and the email so the two never drift
 * into describing the same event differently.
 */
export function describeChange(change: PriceChange): string {
  if (change.media) return `${change.displayName}${describeMedia(change, change.media)}`;
  switch (change.kind) {
    case 'added':
      if (!change.after) return `${change.displayName} added to the catalog`;
      return `${change.displayName} added at ${formatRate(change.after.input)} in / ${formatRate(change.after.output)} out${
        change.promotion
          ? ` (${promotionPhrase(change.promotion)}).${promotionAfterwards(change.promotion)}`
          : ''
      }`;
    case 'removed':
      return `${change.displayName} is no longer listed upstream`;
    case 'flagged':
      return `${change.displayName} flagged for review${change.note ? ` — ${change.note}` : ''}`;
    case 'promotion': {
      if (!change.promotion || !change.after) return `${change.displayName} promotion changed`;
      return `${change.displayName}: ${promotionPhrase(change.promotion)}. Now ${standingRates(change.after)}.${promotionAfterwards(change.promotion)}`;
    }
    case 'price': {
      if (!change.before || !change.after) return `${change.displayName} pricing changed`;
      if (change.promotion) {
        return `${change.displayName}: ${promotionPhrase(change.promotion)}. ${movedRates(change.before, change.after)}.${promotionAfterwards(change.promotion)}`;
      }
      const parts: string[] = [];
      for (const field of SIDES) {
        const before = change.before[field];
        const after = change.after[field];
        if (before === after) continue;
        const move = percentChange(before, after);
        const direction = after > before ? 'up' : 'down';
        const magnitude = move === null ? '' : ` ${Math.abs(move).toFixed(move >= 100 ? 0 : 1)}%`;
        parts.push(`${field}${magnitude} ${direction} to ${formatRate(after)}`);
      }
      return parts.length > 0
        ? `${change.displayName}: ${parts.join(', ')}`
        : `${change.displayName} pricing changed`;
    }
  }
}

/** An image model can have a dozen prices, one per size and quality. This many are written out. */
const MAX_MOVES = 4;

const withYear = (day: string): string => `${formatDay(day)}, ${day.slice(0, 4)}`;

function mediaPromotion(note: PromotionNote, off: number | undefined): string {
  switch (note.event) {
    case 'started':
      return `${off}% off${through(note.until)}`;
    case 'changed':
      return `promotion now ${off}% off${through(note.until)}`;
    case 'extended':
      return `promotion extended${through(note.until)}, still ${off}% off`;
    case 'ended':
      return `promotion ended${on(note.until)}`;
  }
}

/** What follows an image or video model's name. */
function describeMedia({ kind, promotion }: PriceChange, media: MediaNews): string {
  const model = `${media.section} model`;
  switch (kind) {
    case 'added':
      return ` (${model}) added at ${media.price}`;
    case 'removed': {
      if (media.departure !== 'retired') return ` (${model}) is no longer listed`;
      const when = media.shutdownDate ? `, shutdown date ${withYear(media.shutdownDate)}` : '';
      return ` (${model}) is being retired by its maker${when}`;
    }
    case 'promotion': {
      if (!promotion) return `: promotion changed`;
      const after =
        promotion.event === 'ended'
          ? `The standard price applies again, after ${media.off}% off.`
          : 'The standard price has not changed.';
      return `: ${mediaPromotion(promotion, media.off)}. ${after}`;
    }
    default: {
      const moves = media.moves ?? [];
      const shown = moves
        .slice(0, MAX_MOVES)
        .map(({ rate, fromText, toText }) => `${fromText} → ${toText} ${rate}`);
      const more = moves.length - shown.length;
      const list = `${shown.join('; ')}${more > 0 ? `; and ${more} more ${more === 1 ? 'price' : 'prices'}` : ''}`;
      return media.correction
        ? `: our record was wrong and is corrected, the vendor's price did not move. ${list}`
        : `: ${list}`;
    }
  }
}

/** One figure when every rate moved alike, only the direction when they agree on that, else neither. */
function mediaMove(moves: MediaMove[]): string {
  const said = new Set(moves.map(({ from, to }) => move(from, to)));
  if (said.size === 1) return `price ${[...said][0]}`;
  if (moves.every(({ from, to }) => to > from)) return 'prices up';
  if (moves.every(({ from, to }) => to < from)) return 'prices down';
  return 'prices changed';
}

function mediaHeadline({ kind, displayName, promotion }: PriceChange, media: MediaNews): string {
  switch (kind) {
    case 'added':
      return `New ${media.section} model: ${displayName}`;
    case 'removed':
      return media.departure === 'retired'
        ? `${displayName} is being retired`
        : `${displayName} is no longer listed`;
    case 'promotion':
      return `${displayName}: ${promotion ? mediaPromotion(promotion, media.off) : 'promotion changed'}`;
    default:
      return media.correction
        ? `${displayName} price corrected`
        : `${displayName} ${mediaMove(media.moves ?? [])}`;
  }
}

/** "up 60%", "up from free", "down to free"; percentages in whole numbers. */
function move(before: number, after: number): string {
  const percent = percentChange(before, after);
  if (percent === null) return 'up from free';
  if (after === 0) return 'down to free';
  const size = Math.abs(percent);
  return `${percent > 0 ? 'up' : 'down'} ${size < 1 ? 'less than 1' : Math.round(size)}%`;
}

/**
 * Which way a price went, naming the side that moved.
 *
 * Direction is never taken from one side and applied to both: output going up
 * with input unchanged used to be announced as "price down".
 */
function describeMove(before: Rates, after: Rates): string {
  const input = before.input === after.input ? null : move(before.input, after.input);
  const output = before.output === after.output ? null : move(before.output, after.output);
  if (input && output) return input === output ? `price ${input}` : `input ${input}, output ${output}`;
  if (input) return `input price ${input}`;
  if (output) return `output price ${output}`;
  return 'price unchanged';
}

/** The headline for one change: short enough for a subject line or a push title. */
export function headlineFor(change: PriceChange): string {
  const name = change.displayName;
  if (change.media) return mediaHeadline(change, change.media);
  switch (change.kind) {
    case 'added':
      return `New in the catalog: ${name}`;
    case 'removed':
      return `${name} is no longer listed`;
    case 'flagged':
      return `${name} flagged for review`;
    case 'promotion':
      return `${name} ${change.promotion ? promotionPhrase(change.promotion) : 'promotion changed'}`;
    case 'price': {
      if (!change.before || !change.after) return `${name} price changed`;
      const moved = describeMove(change.before, change.after);
      switch (change.promotion?.event) {
        case 'started':
          return `${name} promotion: ${moved}`;
        case 'ended':
          return `${name} promotion ended: ${moved}`;
        default:
          return `${name} ${moved}`;
      }
    }
  }
}

type Counted = ChangeKind | 'correction' | 'retired';

const COUNTED: [Counted, string, string][] = [
  ['price', 'price change', 'price changes'],
  ['correction', 'price corrected', 'prices corrected'],
  ['promotion', 'promotion update', 'promotion updates'],
  ['added', 'new model', 'new models'],
  ['retired', 'model retired', 'models retired'],
  ['removed', 'model removed', 'models removed'],
  ['flagged', 'model flagged', 'models flagged'],
];

const countedAs = ({ kind, media }: PriceChange): Counted =>
  media?.correction ? 'correction' : media?.departure === 'retired' ? 'retired' : kind;

/** "2 price changes, 1 new model": each kind of news counted as what it is. */
export function countChanges(changes: PriceChange[]): string {
  return COUNTED.map(([kind, one, many]) => {
    const count = changes.filter((change) => countedAs(change) === kind).length;
    return count === 0 ? '' : `${count} ${count === 1 ? one : many}`;
  })
    .filter(Boolean)
    .join(', ');
}

/** Headline for a whole change set in running text. */
export function summariseChangeSet(set: ChangeSet): string {
  if (set.changes.length === 1) return describeChange(set.changes[0]!);
  return `${countChanges(set.changes)} across ${countProviders(set)}`;
}

/** Headline for a whole change set: the push title and the email subject. */
export function titleFor(set: ChangeSet): string {
  if (set.changes.length === 1) return headlineFor(set.changes[0]!);
  const providers = [...new Set(set.changes.map((change) => change.provider))];
  return `${countChanges(set.changes)}: ${providers.slice(0, 3).join(', ')}${providers.length > 3 ? ' and more' : ''}`;
}

function countProviders(set: ChangeSet): string {
  const providers = new Set(set.changes.map((change) => change.provider));
  return providers.size === 1 ? [...providers][0]! : `${providers.size} providers`;
}

/** Only the changes one subscriber asked about; everything, for `null`. */
export function narrowTo(set: ChangeSet, followed: Iterable<string> | null): ChangeSet {
  if (followed === null) return set;
  const ids = new Set(followed);
  return { ...set, changes: set.changes.filter((change) => ids.has(change.modelId)) };
}

/** One model's week: where it started, where it ended, and how it got there. */
export interface WeekEntry {
  change: PriceChange;
  /** Every price it had, oldest first, when it moved more than once. */
  path?: Rates[];
  /** True when it moved and finished the week where it began. */
  returned?: boolean;
}

/**
 * A week of change sets as one entry per model.
 *
 * Keeping only the last report made a price that went $5 → $10 → $5 read as a
 * 50% cut. The entry spans the whole week instead: the first `before` against
 * the last `after`, with the path between them when there was more than one step.
 */
export function summariseWeek(sets: ChangeSet[]): WeekEntry[] {
  const byModel = new Map<string, PriceChange[]>();
  const ordered = [...sets].sort((a, b) => Date.parse(a.generatedAt) - Date.parse(b.generatedAt));
  for (const change of ordered.flatMap((set) => set.changes)) {
    byModel.set(change.modelId, [...(byModel.get(change.modelId) ?? []), change]);
  }

  return [...byModel.values()]
    .flatMap((history) => (history.some((change) => change.media) ? mediaWeek(history) : [weekOf(history)]))
    .sort((a, b) => a.change.displayName.localeCompare(b.change.displayName));
}

function weekOf(history: PriceChange[]): WeekEntry {
  const last = history[history.length - 1]!;
  if (last.kind === 'removed') return { change: last };

  const added = history.find((change) => change.kind === 'added');
  const moves = history.filter((change) => change.kind === 'price' && change.before && change.after);
  const latest = moves[moves.length - 1];

  // New this week: what matters is what it costs now, not each step to get there.
  if (added) {
    const promotion = latest
      ? latest.promotion?.event === 'ended'
        ? undefined
        : latest.promotion
      : added.promotion;
    return { change: { ...added, after: latest?.after ?? added.after, promotion } };
  }
  if (!latest) return { change: last };
  if (moves.length === 1) return { change: latest };

  const path = [moves[0]!.before!, ...moves.map((change) => change.after!)];
  const change = { ...latest, before: path[0]!, after: path[path.length - 1]! };
  const returned = change.before.input === change.after.input && change.before.output === change.after.output;
  return { change, path, returned };
}

/**
 * An image or video model's week: one entry per kind of news, since its price,
 * its promotion and its retirement are told apart. A rate that moved twice is
 * told from where it began to where it ended.
 */
function mediaWeek(history: PriceChange[]): WeekEntry[] {
  const last = history[history.length - 1]!;
  if (last.kind === 'removed') return [{ change: last }];

  const kinds = new Map<Counted, PriceChange[]>();
  for (const change of history) {
    const kind = countedAs(change);
    kinds.set(kind, [...(kinds.get(kind) ?? []), change]);
  }
  return [...kinds.values()].map((same) => {
    const latest = same[same.length - 1]!;
    if (latest.kind !== 'price' || !latest.media || same.length === 1) return { change: latest };
    const rates = new Map<string, MediaMove>();
    for (const next of same.flatMap((change) => change.media?.moves ?? [])) {
      const first = rates.get(next.rate);
      rates.set(next.rate, first ? { ...next, from: first.from, fromText: first.fromText } : next);
    }
    const moves = [...rates.values()].filter(({ from, to }) => from !== to);
    return {
      change: { ...latest, media: { ...latest.media, moves } },
      ...(moves.length === 0 ? { returned: true } : {}),
    };
  });
}

/** A week entry in words. Falls back to `describeChange` for a single step. */
export function describeWeek(entry: WeekEntry): string {
  const { change, path, returned } = entry;
  if (change.media && returned) return `${change.displayName}: moved and came back to where it began`;
  if (!path) return describeChange(change);
  const steps = SIDES.filter((side) => path.some((rates) => rates[side] !== path[0]![side]))
    .map((side) => {
      const values = path
        .map((rates) => rates[side])
        .filter((value, i, all) => i === 0 || value !== all[i - 1]);
      return `${side} ${values.map(formatDollars).join(' → ')}`;
    })
    .join(', ');
  const lead = returned ? 'moved and came back' : `moved ${path.length - 1} times`;
  const promotion = change.promotion ? `, ${promotionPhrase(change.promotion)}` : '';
  return `${change.displayName}: ${lead}${promotion}. ${capitalize(steps)} per 1M tokens.`;
}
