/**
 * What a pull request does to the monthly AI bill: the pure part, with no file
 * system or network.
 *
 * A project commits its workloads (name, model, tokens, volume). The version on
 * the base branch and the one in the pull request are both priced at today's
 * rates, so the difference is what the pull request does and never what a vendor
 * did overnight; the price check in check.mjs is for that.
 *
 * Everything in the workload file may come from a stranger's pull request and is
 * then shown in a comment under this repository's name, so nothing from it is
 * printed that could be a link, a mention, markup or a second line.
 */
import { MODEL_ID, inForce } from './check.mjs';

/** How this action finds its own comment again. */
export const COMMENT_MARKER = '<!-- promptspend-ai-cost -->';

const MAX_WORKLOADS = 200;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._()+-]{0,79}$/u;
const NUMBERS = ['inputTokens', 'outputTokens', 'requestsPerMonth'];
const KNOWN = new Set(['name', 'model', 'cachedInputTokens', 'batch', ...NUMBERS]);

/** Read a workload file, or say exactly what is wrong with it. */
export function parseWorkloads(text, file) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${file} is not valid JSON.`);
  }
  const list = data?.workloads;
  if (!Array.isArray(list)) throw new Error(`${file} needs a "workloads" list.`);
  if (list.length > MAX_WORKLOADS) throw new Error(`${file} lists more than ${MAX_WORKLOADS} workloads.`);

  const names = new Set();
  return list.map((entry, index) => {
    const where = `${file}, workload ${index + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      throw new Error(`${where}: not an object.`);
    // GitHub turns "www." into a link by itself.
    if (typeof entry.name !== 'string' || !NAME.test(entry.name) || /www\./i.test(entry.name))
      throw new Error(`${where}: "name" must be up to 80 letters, digits, spaces or . _ ( ) + -`);
    if (names.has(entry.name)) throw new Error(`${where}: another workload has the same name.`);
    names.add(entry.name);
    if (typeof entry.model !== 'string' || !MODEL_ID.test(entry.model))
      throw new Error(`${where}: "model" must be a model id from https://promptspend.dev/v1/models`);
    for (const field of NUMBERS) {
      if (!isCount(entry[field])) throw new Error(`${where}: "${field}" must be a number, zero or more.`);
    }
    const cachedInputTokens = entry.cachedInputTokens ?? 0;
    if (!isCount(cachedInputTokens) || cachedInputTokens > entry.inputTokens)
      throw new Error(`${where}: "cachedInputTokens" must be a number no larger than "inputTokens".`);
    if (entry.batch !== undefined && typeof entry.batch !== 'boolean')
      throw new Error(`${where}: "batch" must be true or false.`);
    // A misspelled optional field would otherwise change the total silently.
    if (Object.keys(entry).some((key) => !KNOWN.has(key)))
      throw new Error(`${where}: has a field this check does not know. It reads ${[...KNOWN].join(', ')}.`);
    return {
      name: entry.name,
      model: entry.model,
      inputTokens: entry.inputTokens,
      outputTokens: entry.outputTokens,
      requestsPerMonth: entry.requestsPerMonth,
      cachedInputTokens,
      batch: entry.batch === true,
    };
  });
}

function isCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e15;
}

/**
 * One workload's monthly cost in dollars at the rates in force on `today`.
 *
 * The same rules as the PromptSpend calculator (packages/core, `conversationCost`;
 * a test holds the two together): a request past a long-context threshold pays
 * that tier's rates throughout, cached tokens cost the full rate where the vendor
 * publishes no cached one, and batch applies only where a discount is published.
 */
export function monthlyCost(model, workload, today) {
  const pricing = inForce(model.pricing, today);
  const tier = pricing.longContext;
  const long =
    tier &&
    (tier.thresholdInclusive === true
      ? workload.inputTokens >= tier.thresholdTokens
      : workload.inputTokens > tier.thresholdTokens);
  const rates = long ? tier : pricing;
  const discount = workload.batch ? (pricing.batchDiscount ?? 1) : 1;
  const cachedDiscount = workload.batch ? (pricing.batchCachedInputDiscount ?? discount) : 1;
  const cachedRate =
    rates.cachedInput === undefined ? rates.input * discount : rates.cachedInput * cachedDiscount;
  const perRequest =
    (workload.inputTokens - workload.cachedInputTokens) * rates.input * discount +
    workload.cachedInputTokens * cachedRate +
    workload.outputTokens * rates.output * discount;
  return (perRequest * workload.requestsPerMonth) / 1_000_000;
}

/**
 * Price both versions and line them up by name.
 *
 * @param {object} args
 * @param {ReturnType<typeof parseWorkloads> | null} args.before null when there is nothing to compare with
 * @param {ReturnType<typeof parseWorkloads>} args.after
 * @param {object[]} args.models every model the catalog lists, aliases included
 * @param {string} args.today    YYYY-MM-DD
 */
export function compareCosts({ before, after, models, today }) {
  const byId = new Map(models.map((m) => [m.id, m]));
  const unpriced = new Set();
  let checked = null;

  const price = (workload) => {
    if (!workload) return null;
    const listed = byId.get(workload.model);
    // An alias routes to another model and is billed as that model.
    const billed = listed?.aliasOf ? (byId.get(listed.aliasOf) ?? listed) : listed;
    if (!billed) {
      unpriced.add(workload.model);
      return { model: workload.model, cost: null };
    }
    const date = billed.provenance?.lastVerified;
    // The oldest date among the prices used: the only one true of all of them.
    if (/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && (checked === null || date < checked)) checked = date;
    return { model: workload.model, cost: monthlyCost(billed, workload, today) };
  };

  const old = new Map((before ?? []).map((w) => [w.name, w]));
  const rows = after.map((workload) => ({
    name: workload.name,
    before: price(old.get(workload.name)),
    after: price(workload),
  }));
  const kept = new Set(after.map((w) => w.name));
  for (const workload of before ?? []) {
    if (!kept.has(workload.name)) rows.push({ name: workload.name, before: price(workload), after: null });
  }

  // A workload with no price on one side is left out of both totals: counting
  // the other side alone would report a saving or an increase nobody made.
  const counted = rows.filter((r) => r.before?.cost !== null && r.after?.cost !== null);
  const sum = (side) => counted.reduce((total, row) => total + (row[side]?.cost ?? 0), 0);
  return {
    compared: before !== null,
    rows,
    before: sum('before'),
    after: sum('after'),
    unpriced: [...unpriced].sort(),
    checked,
  };
}

/** Whole dollars from $100, cents below, and never "$0.00" for something that costs money. */
export function usd(value) {
  const size = Math.abs(value);
  if (size > 0 && size < 0.005) return 'under $0.01';
  const digits = size >= 100 ? 0 : 2;
  return `$${size.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function change(before, after) {
  const difference = after - before;
  if (Math.abs(difference) < 0.005) return 'none';
  const percent = before > 0 ? Math.round((Math.abs(difference) / before) * 100) : 0;
  const sign = difference > 0 ? '+' : '-';
  return `${sign}${usd(difference)}/month${percent > 0 ? ` (${sign}${percent}%)` : ''}`;
}

/** The comment and job-summary text. */
export function renderCost(result, { budget = null } = {}) {
  const title = result.compared
    ? `AI cost change: ${change(result.before, result.after)}`
    : `AI cost: ${usd(result.after)}/month`;
  const cell = (side) =>
    side === null ? '—' : `${side.cost === null ? 'no price' : usd(side.cost)}<br>\`${side.model}\``;
  const lines = [`## ${title}`, ''];

  if (result.compared) {
    lines.push('| Workload | Before | After | Change |', '| --- | ---: | ---: | ---: |');
    for (const row of result.rows) {
      const difference =
        row.before?.cost === null || row.after?.cost === null
          ? 'not counted'
          : change(row.before?.cost ?? 0, row.after?.cost ?? 0);
      lines.push(`| ${row.name} | ${cell(row.before)} | ${cell(row.after)} | ${difference} |`);
    }
    lines.push(
      `| **Total** | **${usd(result.before)}** | **${usd(result.after)}** | **${change(result.before, result.after)}** |`,
    );
  } else {
    lines.push('| Workload | Per month |', '| --- | ---: |');
    for (const row of result.rows) lines.push(`| ${row.name} | ${cell(row.after)} |`);
  }

  if (result.unpriced.length > 0)
    lines.push(
      '',
      `Not in the catalog, so not counted: ${result.unpriced.map((id) => `\`${id}\``).join(', ')}.`,
    );
  if (budget !== null)
    lines.push(
      '',
      result.after > budget
        ? `**Over the budget of ${usd(budget)}/month** by ${usd(result.after - budget)}.`
        : `Within the budget of ${usd(budget)}/month.`,
    );
  lines.push(
    '',
    `At today's list prices, before tax and any discount of your own; cache writes are not included. ` +
      `${result.checked ? `Prices checked ${result.checked}, ` : ''}[PromptSpend](https://promptspend.com).`,
  );
  return { title, body: `${lines.join('\n')}\n` };
}
