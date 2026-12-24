/**
 * The daily early warning that runs beside vendor-wide capture.
 *
 * Vendor-wide capture takes a new model the morning the price feed carries it.
 * Three things it cannot do on its own, so this check names them in the daily
 * coverage issue instead:
 *
 * 1. Models a tracked vendor already sells (they are listed on OpenRouter) that
 *    the feed has not caught up with. Alert only: nothing is published until
 *    the feed carries the maker's own price, because a reseller's price is not
 *    the vendor's (see `$coverage` in data/pricing-overrides.json).
 * 2. Companies PromptSpend has never tracked. Setting one up (name, country,
 *    price page, free-tier record) is Andrew's call, made per company.
 * 3. Rows held back as likely second names for a published model
 *    (scripts/lib/capture-guard.ts), so a wrong hold is seen the same day.
 *
 * Both OpenRouter lists are compared with what it listed on the start date
 * (data/feed-start-line.json), so only what is new since then is named.
 * Pure so it can be tested against fixtures.
 */
import type { StartLine } from './capture-rules';
import type { HeldRow } from './capture-guard';
import type { Allowlist } from './normalize';

/** Letters and digits of an id's last part, ignoring an OpenRouter variant suffix (`:free`, `:thinking`). */
export function squash(id: string): string {
  const leaf = id.slice(id.lastIndexOf('/') + 1).replace(/:.*$/, '');
  return leaf.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export interface UnfedModel {
  openrouterId: string;
  providerId: string;
}

/** A model deliberately left out, so the early warning stops naming it (`openrouter` in data/coverage-ignore.json). */
export interface OpenRouterIgnoreRule {
  /** A regular expression (as a string) over the OpenRouter id, without its variant suffix. */
  openrouterId: string;
  reason: string;
}

export function vendorSlug(id: string): string {
  return id.slice(0, Math.max(0, id.indexOf('/'))).replace(/^~/, '');
}

/**
 * OpenRouter models under a tracked vendor that are new since the start line
 * and appear neither in the catalog nor anywhere in the feed. A model the feed
 * does carry is the daily sync's business (captured, or deliberately left out),
 * and one with a recorded decision in `ignore` is not named again.
 */
export function findUnfedModels(args: {
  openrouterIds: readonly string[];
  startLine: StartLine;
  allowlist: Allowlist;
  published: readonly { id: string; displayName: string }[];
  feedKeys: readonly string[];
  ignore?: readonly OpenRouterIgnoreRule[];
}): UnfedModel[] {
  const { openrouterIds, startLine, allowlist, published, feedKeys, ignore = [] } = args;
  const ignored = ignore.map((rule) => new RegExp(rule.openrouterId));
  const providerOf = new Map<string, string>();
  for (const maker of allowlist.makers ?? []) {
    for (const slug of maker.openrouter ?? []) providerOf.set(slug, maker.providerId);
  }
  const known = new Set(startLine.openrouterModels);
  const names = [
    ...published.flatMap((model) => [squash(model.id), squash(model.displayName)]),
    ...feedKeys.map(squash),
  ].filter((name) => name.length > 0);
  const seen = (id: string) => {
    const leaf = squash(id);
    return names.some((name) => name === leaf || name.endsWith(leaf));
  };

  const found = new Map<string, UnfedModel>();
  for (const id of openrouterIds) {
    // `~vendor/…-latest` ids are OpenRouter's floating pointers, not models.
    if (id.startsWith('~')) continue;
    const base = id.replace(/:.*$/, '');
    const providerId = providerOf.get(vendorSlug(base));
    if (!providerId || known.has(id) || known.has(base) || found.has(base) || seen(base)) continue;
    if (ignored.some((pattern) => pattern.test(base))) continue;
    found.set(base, { openrouterId: base, providerId });
  }
  return [...found.values()].sort((a, b) => a.openrouterId.localeCompare(b.openrouterId));
}

/**
 * OpenRouter vendor slugs that were not listed on the start date and that no
 * maker rule tracks. A model with a recorded decision in `ignore` does not name
 * its company; any other model of that company still does.
 */
export function findNewVendors(args: {
  openrouterIds: readonly string[];
  startLine: StartLine;
  allowlist: Allowlist;
  ignore?: readonly OpenRouterIgnoreRule[];
}): string[] {
  const { openrouterIds, startLine, allowlist, ignore = [] } = args;
  const ignored = ignore.map((rule) => new RegExp(rule.openrouterId));
  const known = new Set([
    ...startLine.openrouterVendors,
    ...(allowlist.makers ?? []).flatMap((maker) => maker.openrouter ?? []),
  ]);
  const fresh = new Set<string>();
  for (const id of openrouterIds) {
    if (id.startsWith('~')) continue;
    const slug = vendorSlug(id);
    if (!slug || known.has(slug)) continue;
    const base = id.replace(/:.*$/, '');
    if (ignored.some((pattern) => pattern.test(base))) continue;
    fresh.add(slug);
  }
  return [...fresh].sort();
}

/** The issue's extra sections; empty when there is nothing to say. */
export function renderEarlyWarning(args: {
  unfed: readonly UnfedModel[];
  vendors: readonly string[];
  held: readonly HeldRow[];
}): string {
  const { unfed, vendors, held } = args;
  const lines: string[] = [];
  if (unfed.length > 0) {
    lines.push(
      '## Sold, but not in the price feed yet',
      '',
      'A tracked vendor lists these on OpenRouter, and the feed does not carry them yet. Nothing is published: ' +
        'the daily sync adds each one, flagged for review, the morning the feed carries the maker’s own price. To leave one out on purpose, add it with a reason to ' +
        '`openrouter` in `data/coverage-ignore.json`.',
      '',
      '| OpenRouter id | Vendor |',
      '| --- | --- |',
      ...unfed.map((row) => `| \`${row.openrouterId}\` | ${row.providerId} |`),
      '',
    );
  }
  if (vendors.length > 0) {
    lines.push(
      '## Companies PromptSpend does not track yet',
      '',
      'New on OpenRouter since the start line. Each needs Andrew’s go-ahead before it is set up ' +
        '(a provider in `data/models-allowlist.json`, a maker rule, a free-tier record). To leave one out on purpose, ' +
        'add its models with a reason to `openrouter` in `data/coverage-ignore.json`.',
      '',
      ...vendors.map((slug) => `- \`${slug}\` (https://openrouter.ai/${slug})`),
      '',
    );
  }
  if (held.length > 0) {
    lines.push(
      '## Held back as likely duplicates',
      '',
      'Captured by a vendor rule but not published: the same vendor already has a model with this name and price. ' +
        'If one is really new, give it a `displayName` override in `data/pricing-overrides.json` and the next sync publishes it.',
      '',
      '| Feed key | Price (in / out per 1M) | Looks like |',
      '| --- | --- | --- |',
      ...held.map(
        (row) =>
          `| \`${row.sourceKey}\` | $${row.inputPerMillion} / $${row.outputPerMillion} | \`${row.likelyDuplicateOf}\` |`,
      ),
      '',
    );
  }
  return lines.join('\n');
}
