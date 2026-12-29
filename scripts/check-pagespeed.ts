/**
 * Real page-speed check against the live site (SEO register 3.13).
 *
 *   npx tsx scripts/check-pagespeed.ts
 *
 * Asks Google's PageSpeed Insights for a phone-sized lab run of a few
 * representative pages and fails when one misses its budget. It runs after each
 * deploy (the pages it measures are the ones just published) and weekly, from
 * `.github/workflows/pagespeed.yml`. The key arrives in PAGESPEED_API_KEY; without
 * it the check says so and exits 0, the same as the other keyed checks.
 *
 * Lab numbers move between runs: in December 2026 the same page scored 73 on
 * one run and 97 on the next with nothing changed. So a page is judged on the
 * middle of three runs, each number by itself: one busy PageSpeed machine cannot
 * fail it, and one lucky run cannot pass it. The runs go round all the pages
 * rather than one page three times, so they are minutes apart. The third is
 * skipped when the first two already settle it.
 */

const SITE = (process.env.SITE_URL ?? 'https://promptspend.com').replace(/\/$/, '');

/** One of each kind of page that people land on, including a featured comparison. */
export const PAGES = [
  '/',
  '/models/',
  '/compare/claude-sonnet-5-5-vs-gpt-6-1-sol/',
  '/providers/anthropic/',
  '/about/',
  '/receipt/',
  '/token-counter/',
  '/writing/cheapest-llm-api/',
] as const;

/**
 * Set on 2026-12-29 from the runs before it: every page's headline was at
 * 0.9-1.1 s and all but one score of forty was 90 or better. The old limits
 * (80, and 2.5-3 s) would have passed a homepage three times slower.
 */
export const BUDGET = {
  /** Lighthouse performance score, 0-100, phone profile. */
  performance: 90,
  /** Largest contentful paint, milliseconds. Google's "good" line is 2500. */
  lcp: 1500,
  /** Cumulative layout shift: Google's "good" line. */
  cls: 0.1,
  /**
   * Total blocking time, milliseconds: how long the page ignores a tap while it
   * starts. Google's own line is 200-600. Most of it is the outside services'
   * scripts, which stay (owner decision), and single runs reached 426 on an
   * unchanged homepage, so 300 would fail about one release in five for nothing.
   */
  tbt: 450,
  /**
   * Kilobytes the page downloads from the site itself: script, style, typefaces,
   * pictures and prices. Pages measured 325-342 on 2026-12-29. What outside
   * services add (471-520 KB that day) is reported and not judged.
   */
  ownKb: 400,
} as const;

/**
 * Pages with limits of their own, each with the reason.
 *
 * The homepage and the Receipt are apps, with more script than a page of text:
 * 425 and 442 KB. The Receipt also draws its content by script, and measured
 * 2.9-3.3 s on 2026-12-29 (review finding PERF-05). Its limit is that plus a
 * little, so it cannot get worse unnoticed; delete it once the page is fixed.
 */
export const PAGE_BUDGET: Readonly<Record<string, Partial<Record<keyof typeof BUDGET, number>>>> = {
  '/': { ownKb: 500 },
  '/receipt/': { lcp: 3500, ownKb: 520 },
};

/** Runs per page; the middle one counts. */
export const RUNS = 3;

export interface Measure {
  performance: number;
  lcp: number;
  cls: number;
  tbt: number;
  /** Kilobytes downloaded from the site itself, and from everybody else. */
  ownKb: number;
  outsideKb: number;
}

/** The middle value; of two, the worse is not known yet, so this wants an odd number. */
function middle(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

/** Each number's own middle across the runs. */
export function median(runs: readonly Measure[]): Measure {
  const of = (key: keyof Measure) => middle(runs.map((run) => run[key]));
  return {
    performance: of('performance'),
    lcp: of('lcp'),
    cls: of('cls'),
    tbt: of('tbt'),
    ownKb: of('ownKb'),
    outsideKb: of('outsideKb'),
  };
}

export function overBudget(measure: Measure, path = ''): string[] {
  const budget = { ...BUDGET, ...PAGE_BUDGET[path] };
  const misses: string[] = [];
  if (measure.performance < budget.performance)
    misses.push(`performance ${measure.performance} < ${budget.performance}`);
  if (measure.lcp > budget.lcp) misses.push(`largest paint ${Math.round(measure.lcp)} ms > ${budget.lcp} ms`);
  if (measure.cls > budget.cls) misses.push(`layout shift ${measure.cls.toFixed(3)} > ${budget.cls}`);
  if (measure.tbt > budget.tbt) misses.push(`blocking ${Math.round(measure.tbt)} ms > ${budget.tbt} ms`);
  if (measure.ownKb > budget.ownKb) misses.push(`download ${measure.ownKb} KB > ${budget.ownKb} KB`);
  return misses;
}

/**
 * Whether another run could still change the verdict. Two runs inside every
 * limit settle it: the middle of three cannot be worse than both of them.
 */
export function needsAnotherRun(runs: readonly Measure[], path: string): boolean {
  if (runs.length >= RUNS) return false;
  return runs.length < 2 || runs.some((run) => overBudget(run, path).length > 0);
}

/** Bytes the page downloaded, split into the site's own and everybody else's. */
export function weigh(
  requests: readonly { url?: string; transferSize?: number }[],
  site: string,
): Pick<Measure, 'ownKb' | 'outsideKb'> {
  const host = new URL(site).hostname;
  let own = 0;
  let outside = 0;
  for (const { url, transferSize } of requests) {
    if (!url || !transferSize || !/^https?:/.test(url)) continue;
    if (new URL(url).hostname === host) own += transferSize;
    else outside += transferSize;
  }
  return { ownKb: Math.round(own / 1024), outsideKb: Math.round(outside / 1024) };
}

interface PsiResponse {
  lighthouseResult: {
    categories: { performance: { score: number } };
    audits: Record<
      string,
      { numericValue?: number; details?: { items?: { url?: string; transferSize?: number }[] } }
    >;
  };
}

async function measure(path: string, key: string): Promise<Measure> {
  const url = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  url.searchParams.set('url', `${SITE}${path}`);
  url.searchParams.set('strategy', 'mobile');
  url.searchParams.set('category', 'performance');
  url.searchParams.set('key', key);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`PageSpeed refused ${path}: ${response.status} ${await response.text()}`);
  const { lighthouseResult: result } = (await response.json()) as PsiResponse;
  return {
    performance: Math.round(result.categories.performance.score * 100),
    lcp: result.audits['largest-contentful-paint']?.numericValue ?? Number.POSITIVE_INFINITY,
    cls: result.audits['cumulative-layout-shift']?.numericValue ?? Number.POSITIVE_INFINITY,
    tbt: result.audits['total-blocking-time']?.numericValue ?? Number.POSITIVE_INFINITY,
    ...weigh(result.audits['network-requests']?.details?.items ?? [], SITE),
  };
}

async function main(): Promise<void> {
  const key = process.env.PAGESPEED_API_KEY;
  if (!key) {
    console.log('PAGESPEED_API_KEY is not set; skipping.');
    return;
  }
  const runs = new Map<string, Measure[]>(PAGES.map((path) => [path, []]));
  for (let round = 1; round <= RUNS; round++) {
    for (const [path, done] of runs) {
      if (needsAnotherRun(done, path)) done.push(await measure(path, key));
    }
  }
  let failed = 0;
  for (const [path, done] of runs) {
    // Two runs only when both were inside every limit; then the first will do.
    const result = done.length === RUNS ? median(done) : done[0]!;
    const misses = overBudget(result, path);
    const line =
      `${path}: performance ${result.performance}, largest paint ${Math.round(result.lcp)} ms, ` +
      `layout shift ${result.cls.toFixed(3)}, blocking ${Math.round(result.tbt)} ms; ` +
      `${result.ownKb} KB of its own and ${result.outsideKb} KB from outside services; ` +
      `runs ${done.map((run) => `${run.performance} (blocking ${Math.round(run.tbt)} ms)`).join(', ')}`;
    if (misses.length === 0) console.log(`✓ ${line}`);
    else {
      failed++;
      console.log(`::error::${line} — over budget: ${misses.join('; ')}`);
    }
  }
  if (failed > 0) process.exitCode = 1;
}

if (process.argv[1]?.endsWith('check-pagespeed.ts')) {
  main().catch((cause: unknown) => {
    console.error(`::error::${cause instanceof Error ? cause.message : String(cause)}`);
    process.exitCode = 1;
  });
}
