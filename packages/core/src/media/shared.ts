/**
 * What the media catalogs (the Images and Video price files) have in common.
 *
 * Each section keeps its own file, its own unit and its own validator, so a
 * text tool can never read a media price by accident. What a row records
 * apart from its unit is the same in every media section: the provider list,
 * the status (archived, never deleted), where and when the price was read,
 * and promotions. Those rules live here once, so a fix to one is a fix to all.
 */

export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
export const MEDIA_STATUSES = ['current', 'preview', 'deprecated'] as const;
export type MediaModelStatus = (typeof MEDIA_STATUSES)[number];

export interface MediaProvider {
  id: string;
  name: string;
  /** ISO 3166-1 alpha-2, upper case. Shares the flag rule with text providers. */
  country: string;
  /** The page this section's prices are read from. */
  pricingUrl: string;
}

/** A promotion with a published end date. Never folded into the base price. */
export interface MediaIntro {
  /** Multiplier the vendor applies until `until` (0.5 = half price). */
  factor: number;
  until: string;
  note?: string;
}

/** A promotion the vendor has announced without an end date. Shown, never used in estimates. */
export interface MediaOpenPromo {
  factor: number;
  note: string;
}

export interface MediaProvenance {
  source: 'vendor';
  /** The day the vendor's own page was last read and agreed. */
  lastVerified: string;
  /** The vendor's own pricing page. */
  verifiedUrl: string;
  /** The day a published price last moved. */
  lastChanged?: string;
  needsReview?: boolean;
  reviewNote?: string;
}

/** The fields every media row carries, whatever its unit. */
export interface MediaRowBase {
  id: string;
  vendorModelId: string;
  providerId: string;
  displayName: string;
  aka?: string;
  status: MediaModelStatus;
  shutdownDate?: string;
  /** The day the maker released it, from the maker's own announcement. Absent until read. */
  releaseDate?: string;
  intro?: MediaIntro;
  openPromo?: MediaOpenPromo;
  provenance: MediaProvenance;
}

/** Phrases that belong in the text catalog, never on a media row's prose. */
export const TOKEN_PRICE_WORDING = /per\s+(1m|million)\s+tokens?/i;

export function isRate(value: unknown, max = Number.POSITIVE_INFINITY): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;
}

export function isHttps(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** FNV-1a, 64-bit, 16 hex characters: the same family as the text catalog's hash. */
export function fnv1a(text: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const bytes = new TextEncoder().encode(text);
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

/** The provider list: unique lowercase ids, a name, a country and an https page. */
export function validateMediaProviders(providers: unknown[], errors: string[]): Set<string> {
  const providerIds = new Set<string>();
  for (const [i, raw] of providers.entries()) {
    const p = raw as Partial<MediaProvider> | null;
    const label = `providers[${i}]${p?.id ? ` (${p.id})` : ''}`;
    if (typeof p?.id !== 'string' || !ID.test(p.id)) errors.push(`${label}: id must be lowercase`);
    else if (providerIds.has(p.id)) errors.push(`${label}: duplicate provider id`);
    else providerIds.add(p.id);
    if (typeof p?.name !== 'string' || p.name.trim() === '') errors.push(`${label}: name is required`);
    if (typeof p?.country !== 'string' || !/^[A-Z]{2}$/.test(p.country))
      errors.push(`${label}: country must be a two-letter upper-case code`);
    if (!isHttps(p?.pricingUrl)) errors.push(`${label}: pricingUrl must be an https address`);
  }
  return providerIds;
}

export interface CommonRowOptions {
  label: string;
  providerIds: Set<string>;
  /** The catalog's own date (`generatedAt`), so a file stays valid until it is rewritten. */
  today: string;
  /** Whether an intro that ended before `today` is an error. The video
   *  section's daily check removes ended intros itself, so it passes false. */
  rejectExpiredIntro?: boolean;
}

/**
 * Identity, status, promotions and provenance: everything on a media row
 * except its prices. The caller checks the id itself first.
 */
export function validateMediaRowBase(
  m: Partial<MediaRowBase>,
  opts: CommonRowOptions,
  errors: string[],
): void {
  const { label, providerIds, today } = opts;
  if (!providerIds.has(m.providerId as string))
    errors.push(`${label}: providerId "${m.providerId}" is not listed`);
  else if (!m.id!.startsWith(`${m.providerId}-`))
    errors.push(`${label}: id must start with its provider ("${m.providerId}-")`);
  if (typeof m.vendorModelId !== 'string' || m.vendorModelId.trim() === '')
    errors.push(`${label}: vendorModelId is required`);
  if (typeof m.displayName !== 'string' || m.displayName.trim() === '')
    errors.push(`${label}: displayName is required`);
  if (!MEDIA_STATUSES.includes(m.status as MediaModelStatus))
    errors.push(`${label}: status must be one of ${MEDIA_STATUSES.join(', ')}`);
  if (m.shutdownDate !== undefined && !DATE.test(m.shutdownDate))
    errors.push(`${label}: shutdownDate must be YYYY-MM-DD`);
  if (m.releaseDate !== undefined && !DATE.test(m.releaseDate))
    errors.push(`${label}: releaseDate must be YYYY-MM-DD`);

  // Text-catalog fields on a media row mean a row was pasted into the wrong file.
  for (const foreign of ['pricing', 'contextWindow', 'tokenizer', 'capabilityIndex'] as const) {
    if (foreign in (m as object)) errors.push(`${label}: "${foreign}" is a text-catalog field`);
  }

  if (m.intro !== undefined) {
    if (!(isRate(m.intro.factor, 1) && m.intro.factor > 0 && m.intro.factor < 1))
      errors.push(`${label}: intro.factor must be a discount between 0 and 1`);
    if (typeof m.intro.until !== 'string' || !DATE.test(m.intro.until))
      errors.push(`${label}: an intro rate must keep its end date (intro.until, YYYY-MM-DD)`);
    else if (opts.rejectExpiredIntro !== false && m.intro.until < today)
      errors.push(`${label}: intro expired on ${m.intro.until}`);
  }
  if (m.openPromo !== undefined) {
    if (!(isRate(m.openPromo.factor, 1) && m.openPromo.factor > 0 && m.openPromo.factor < 1))
      errors.push(`${label}: openPromo.factor must be a discount between 0 and 1`);
    if (typeof m.openPromo.note !== 'string' || m.openPromo.note.trim() === '')
      errors.push(`${label}: openPromo needs a note`);
  }

  const pr = m.provenance;
  if (!pr || pr.source !== 'vendor')
    errors.push(`${label}: provenance.source must be "vendor" (first-party only)`);
  else {
    if (typeof pr.lastVerified !== 'string' || !DATE.test(pr.lastVerified))
      errors.push(`${label}: provenance.lastVerified must be YYYY-MM-DD`);
    else if (pr.lastVerified > today) errors.push(`${label}: lastVerified is after generatedAt`);
    if (!isHttps(pr.verifiedUrl)) errors.push(`${label}: provenance.verifiedUrl must be an https address`);
    if (pr.lastChanged !== undefined) {
      if (!DATE.test(pr.lastChanged)) errors.push(`${label}: provenance.lastChanged must be YYYY-MM-DD`);
      else if (typeof pr.lastVerified === 'string' && pr.lastChanged > pr.lastVerified)
        errors.push(`${label}: changed ${pr.lastChanged} but last verified ${pr.lastVerified}`);
    }
    if (pr.needsReview === true && (typeof pr.reviewNote !== 'string' || pr.reviewNote.trim() === ''))
      errors.push(`${label}: a flagged row needs a reviewNote saying why`);
  }
}

/** Whether an intro rate is still running on `isoDate` (YYYY-MM-DD). */
export function introActive(intro: MediaIntro | undefined, isoDate: string): boolean {
  return intro !== undefined && intro.until >= isoDate;
}
