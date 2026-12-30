/**
 * What is still waiting for a person, as two rolling issues.
 *
 * The sync used to comment each new flag on an open issue and leave closing it
 * to somebody. A flag that had since cleared still read as open, one that had
 * not was buried under later comments, and nothing said how long a wrong price
 * had been waiting. These build the whole current list from the published data
 * every morning: a row leaves it the day it is settled, the issue closes when
 * nothing is left, and a row still here after two days is announced again.
 *
 * Pure; `scripts/review-inbox.ts` reads the files and touches the issues.
 */
import type { ImageCatalog } from '../../src/lib/images/types';
import type { Model } from '../../src/lib/pricing/types';
import type { VideoCatalog } from '../../src/lib/video/types';
import { daysRunning } from './check-health';
import { cell, listedSince, type IssueItem, type RollingIssue } from './rolling-issue';
import type { VendorCheckReport } from './vendor-check';

/** Open for more than this many days, a row is announced a second time. */
export const LATE_AFTER_DAYS = 2;

export const PRICING_ISSUE = 'Pricing rows flagged for review';
export const FREE_TIER_ISSUE = 'Free-tier wording changed at the source';

/** Taken from the catalogs' own types, so a moved field fails to compile here
 *  instead of quietly emptying the list. */
export type MediaRow = Pick<
  ImageCatalog['models'][number] | VideoCatalog['models'][number],
  'id' | 'displayName' | 'provenance'
>;

interface Waiting {
  id: string;
  /** Table cells between the name and the age; already safe for a table. */
  cells: string[];
  /** YYYY-MM-DD when the data itself says; otherwise the issue remembers. */
  since?: string;
}

/** Rows with their age, oldest first. A late one has a new key, which is what
 *  makes the issue announce it again. */
function aged(rows: readonly Waiting[], openBody: string | undefined, today: string): IssueItem[] {
  const known = listedSince(openBody ?? '');
  return rows
    .map((row) => {
      const since = row.since ?? known.get(row.id) ?? known.get(`${row.id}!late`) ?? today;
      const days = daysRunning(since, today);
      const late = days > LATE_AFTER_DAYS;
      const age = late ? `**${days} days**` : days === 1 ? 'today' : `${days} days`;
      return {
        key: late ? `${row.id}!late` : row.id,
        since,
        line: `| ${[...row.cells, age].join(' | ')} |`,
      };
    })
    .sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : a.key < b.key ? -1 : 1));
}

const money = (value: number): string => `$${value}`;

export function pricingInbox(input: {
  models: readonly Model[];
  vendorCheck: VendorCheckReport | undefined;
  media: readonly { section: 'images' | 'video'; rows: readonly MediaRow[] }[];
  openBody: string | undefined;
  today: string;
}): RollingIssue {
  const readings = new Map((input.vendorCheck?.items ?? []).map((item) => [item.id, item]));
  const text: Waiting[] = input.models
    .filter((model) => model.provenance.needsReview)
    .map((model) => {
      const reading = readings.get(model.id);
      const { input: rateIn, output } = model.pricing;
      return {
        id: model.id,
        cells: [
          `${cell(model.displayName)} \`${cell(model.id)}\``,
          `${money(rateIn)} / ${money(output)}`,
          reading?.page
            ? `[${money(reading.page.input)} / ${money(reading.page.output)}](${reading.url})`
            : reading
              ? `[not found on the page](${reading.url})`
              : 'not read',
          cell(model.provenance.reviewNote ?? ''),
        ],
      };
    });
  const media: Waiting[] = input.media.flatMap(({ section, rows }) =>
    rows
      .filter((row) => row.provenance.needsReview)
      .map((row) => ({
        id: `${section}:${row.id}`,
        cells: [
          `${cell(row.displayName)} \`${cell(row.id)}\` (${section})`,
          'see its page',
          `[vendor page](${row.provenance.verifiedUrl})`,
          cell(row.provenance.reviewNote ?? ''),
        ],
      })),
  );
  return {
    title: PRICING_ISSUE,
    labels: ['pricing', 'needs-review'],
    intro:
      'These rows are published and marked for review on their pages. This list is rewritten every morning: a row leaves it once it is settled, and the issue closes itself when none are left. Prices are USD per 1M tokens, input / output.',
    header: '| Model | We publish | Vendor page says | Why | Waiting |\n| --- | --- | --- | --- | --- |',
    items: aged([...text, ...media], input.openBody, input.today),
    outro: [
      '**To settle a text model**, open the vendor page. If the vendor is right, record its price in `data/pricing-overrides.json` with the `verifiedUrl`, never in `pricing.json`, which the next sync overwrites. If a change is being held and the new price is correct, put it in that row as `confirmedPrice`.',
      '**To settle an image or video model**, correct the row in `public/data/images.json` or `public/data/video.json`, clear `needsReview` and `reviewNote`, set `provenance.lastChanged` to today if the vendor moved the price (leave it alone if our figure was wrong: `/changes/` then calls it a correction), and update `catalogHash` (`npx tsx scripts/validate-catalog.ts` prints it).',
      `A row still waiting after ${LATE_AFTER_DAYS} days is announced again in a comment.`,
    ].join('\n\n'),
    resolved: 'Nothing is waiting for review as of this morning’s sync.',
  };
}

export function freeTierInbox(input: {
  missing: readonly { id: string; url: string; quote: string; changedOn?: string }[];
  openBody: string | undefined;
  today: string;
}): RollingIssue {
  return {
    title: FREE_TIER_ISSUE,
    labels: ['needs-review'],
    intro:
      'The daily check can no longer find these quotes on the vendor pages they came from. Each is shown as **under review** on its free-tier page. This list is rewritten every morning and the issue closes itself when it is empty.',
    header: '| Fact | Source | Quote we hold | Waiting |\n| --- | --- | --- | --- |',
    items: aged(
      input.missing.map((fact) => ({
        id: fact.id,
        cells: [`\`${cell(fact.id)}\``, `[page](${fact.url})`, cell(fact.quote)],
        ...(fact.changedOn ? { since: fact.changedOn } : {}),
      })),
      input.openBody,
      input.today,
    ),
    outro:
      'Re-read the source. If the vendor reworded the same terms, update the quote in `data/free-tiers.json` and move its `readOn`. If the terms changed, update the statement, the provider’s `answer` and `updated` too.',
    resolved: 'Every quoted free-tier term is on its vendor page again, or has been updated.',
  };
}
