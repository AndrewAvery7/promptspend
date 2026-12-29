/**
 * The free cost-math test set behind `/cost-math/`: what the file holds, and
 * the tables the page draws from it.
 *
 * The file (`public/data/cost-math-tests.json`) is the product. This module
 * only counts and quotes it, so the page can never describe a test that is not
 * there. `cost-math.test.ts` works out every answer again two other ways.
 */
export interface CostMathCase {
  id: string;
  group: string;
  vendor: string;
  model: string;
  rule: string;
  source: string;
  readOn: string;
  tier: 'standard' | 'batch' | 'peak';
  region?: string;
  /** The vendor's own page works out this bill and prints this answer. */
  vendorWorked?: boolean;
  /** One entry for each API request, in the vendor's own field names. */
  requests: Record<string, unknown>[];
  expected: {
    /** Exact, as text. */
    usd: string;
    lines: { request: number; item: string; tokens: number; usdPerMillion: string; usd: string }[];
  };
  wrongAnswers?: { usd: string; means: string }[];
}

export interface CostMathRates {
  input: number;
  output: number;
  cachedInput?: number;
  cacheWrite?: number;
  cacheWriteLong?: number;
}

export interface CostMathCard {
  vendor: string;
  source: string;
  readOn: string;
  standard: CostMathRates;
  longPrompt?: CostMathRates & { thresholdTokens: number; appliesAtThreshold: boolean };
  batch?: CostMathRates;
  batchLongPrompt?: CostMathRates;
  peak?: CostMathRates;
  regionalMultiplier?: number;
}

export interface CostMathFile {
  schemaVersion: 1;
  license: string;
  credit: string;
  priceCards: Record<string, CostMathCard>;
  cases: CostMathCase[];
}

const GROUPS: Record<string, string> = {
  plain: 'Input and output at their own rates, down to a fraction of a cent',
  'cached input': 'The lower rate for repeated text, and which counts already include it',
  'cache writes': 'The higher rate some vendors charge to store text for reuse',
  'long prompts': 'Higher rates past a size limit, at the limit and one token either side',
  batch: 'Discounts for work that can wait, which differ from vendor to vendor',
  'reasoning tokens': 'Hidden thinking, billed as output but reported in different places',
  'time and region': 'Peak hours, and extra charges for keeping data in one region',
  'whole conversations': 'Several requests added up, when each one resends what came before',
};

/** The mistakes the page shows, each by the test that catches it. */
const TRAPS: readonly (readonly [title: string, id: string])[] = [
  ['Charging cached tokens twice', 'cache-read-openai-sol'],
  ['Losing fresh tokens', 'cache-read-anthropic-sonnet'],
  ['Missing the thinking', 'reasoning-google-outside'],
  ['Measuring a long prompt without its cached part', 'long-anthropic-haiku-cached'],
  ['Halving everything in batch', 'batch-google-pro-cached'],
];

function groups(file: CostMathFile): string {
  const counts = new Map<string, number>();
  for (const { group } of file.cases) counts.set(group, (counts.get(group) ?? 0) + 1);
  return [
    '| Subject | Tests | What they check |',
    '| --- | ---: | --- |',
    ...[...counts].map(([group, count]) => {
      const about = GROUPS[group];
      if (!about) throw new Error(`cost-math: the group "${group}" has no description`);
      return `| ${group.charAt(0).toUpperCase()}${group.slice(1)} | ${count} | ${about} |`;
    }),
  ].join('\n');
}

function traps(file: CostMathFile): string {
  return TRAPS.map(([title, id]) => {
    const found = file.cases.find((entry) => entry.id === id);
    const wrong = found?.wrongAnswers?.[0];
    if (!found || !wrong) throw new Error(`cost-math: the page quotes "${id}", which has no wrong answer`);
    return `- **${title}.** ${found.rule} In test \`${id}\` the right answer is $${found.expected.usd}. This mistake gives $${wrong.usd}.`;
  }).join('\n');
}

const TABLES: Record<string, (file: CostMathFile) => string> = { groups, traps };

/** Fills the tables and numbers `/cost-math/` asks for; an unknown name stops the build. */
export function fillCostMath(markdown: string, file: CostMathFile, name: string): string {
  const numbers: Record<string, number> = {
    cases: file.cases.length,
    vendors: new Set(file.cases.map((entry) => entry.vendor)).size,
    withWrong: file.cases.filter((entry) => entry.wrongAnswers).length,
    vendorWorked: file.cases.filter((entry) => entry.vendorWorked).length,
  };
  return markdown
    .replace(/^\[\[costmath: ([a-z]+)\]\][ \t]*$/gm, (_, key: string) => {
      const build = TABLES[key];
      if (!build) throw new Error(`${name}: there is no cost-math table called "${key}"`);
      return build(file);
    })
    .replace(/\{\{costmath\.(\w+)\}\}/g, (_, key: string) => {
      const value = numbers[key];
      if (value === undefined) throw new Error(`${name}: there is no cost-math figure called "${key}"`);
      return `${value}`;
    });
}
