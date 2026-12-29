/**
 * The PromptSpend price check: the GitHub Actions entry point.
 *
 * No dependencies, so there is nothing to install or bundle: Node's own fetch,
 * file system and child_process, and the workflow-command protocol GitHub
 * documents (`::error::`, `$GITHUB_OUTPUT`, `$GITHUB_STEP_SUMMARY`).
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMENT_MARKER, compareCosts, parseWorkloads, renderCost, usd } from './cost.mjs';
import { evaluate, findModelIds, parseList, renderSummary } from './check.mjs';

/** Source files worth scanning for a model id. Docs are left out: they mention models they do not call. */
const SCANNED = /\.(py|ts|tsx|js|jsx|mjs|cjs|go|rb|java|kt|cs|rs|php|swift|json|ya?ml|toml|env|ini|cfg)$/i;
const MAX_FILE_BYTES = 1_000_000;
const MAX_FILES = 20_000;
/** The default in action.yml. */
const WORKLOADS = 'promptspend.workloads.json';

function input(name, fallback = '') {
  const value = process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`];
  return value === undefined || value === '' ? fallback : value.trim();
}

/** Workflow commands carry their message on one line; GitHub's escaping rules. */
function escape(text) {
  return String(text).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

/** One line per result: a value with a line break in it would add a result of its own. */
function output(name, value) {
  if (/[\r\n]/.test(value)) throw new Error(`The ${name} result has a line break in it.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function scan(root, ids, lockfile) {
  let files;
  try {
    files = execFileSync('git', ['ls-files', '-z'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean);
  } catch {
    throw new Error(
      'Could not list the repository files. Run actions/checkout first, or set the models input.',
    );
  }
  const found = new Set();
  for (const file of files
    .filter((f) => SCANNED.test(f) && f !== lockfile && !/(^|\/)node_modules\//.test(f))
    .slice(0, MAX_FILES)) {
    const path = join(root, file);
    try {
      if (statSync(path).size > MAX_FILE_BYTES) continue;
      for (const id of findModelIds(readFileSync(path, 'utf8'), ids)) found.add(id);
    } catch {
      // A file listed by git but absent from the working tree (sparse checkout) is skipped.
    }
  }
  return found;
}

/** A call to GitHub with the workflow's own token, which goes nowhere else. */
async function github(token, path, init = {}) {
  const origin = process.env.GITHUB_API_URL || 'https://api.github.com';
  return fetch(`${origin}/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'promptspend-price-check',
      ...init.headers,
    },
  });
}

/** The pull request this run is for, or null. */
function pullRequest() {
  const path = process.env.GITHUB_EVENT_PATH;
  if (!path || !existsSync(path)) return null;
  const pull = JSON.parse(readFileSync(path, 'utf8')).pull_request;
  return Number.isInteger(pull?.number) && /^[0-9a-f]{40,64}$/.test(pull.base?.sha ?? '')
    ? { number: pull.number, base: pull.base.sha }
    : null;
}

/** The workloads on the base branch: a list, or null when they cannot be read. */
async function baseWorkloads(token, pull, file) {
  const path = file.split('/').map(encodeURIComponent).join('/');
  const response = await github(token, `/contents/${path}?ref=${pull.base}`, {
    headers: { Accept: 'application/vnd.github.raw+json' },
  });
  // GitHub also answers 404 when the token may not read the repository, so ask
  // about the commit before calling every workload new.
  if (response.status === 404) {
    const commit = await github(token, `/git/commits/${pull.base}`);
    if (commit.ok) return [];
    throw new Error(`could not read the base branch (HTTP ${commit.status})`);
  }
  if (!response.ok) throw new Error(`could not read the base branch (HTTP ${response.status})`);
  return parseWorkloads(await response.text(), `${file} on the base branch`);
}

/** Post the comment, or rewrite the one from the last run. */
async function comment(token, pull, body, changed) {
  let existing = null;
  for (let page = 1; page <= 10 && !existing; page += 1) {
    const response = await github(token, `/issues/${pull.number}/comments?per_page=100&page=${page}`);
    if (!response.ok) throw new Error(`could not read the comments (HTTP ${response.status})`);
    const comments = await response.json();
    // Only a bot's own comment: anybody can type the marker into theirs.
    existing = comments.find((c) => c.user?.type === 'Bot' && c.body?.startsWith(COMMENT_MARKER)) ?? null;
    if (comments.length < 100) break;
  }
  // Say nothing on a pull request that never touched the cost.
  if (!existing && !changed) return;
  const response = await github(
    token,
    existing ? `/issues/comments/${existing.id}` : `/issues/${pull.number}/comments`,
    {
      method: existing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: `${COMMENT_MARKER}\n${body}` }),
    },
  );
  if (!response.ok) throw new Error(`could not write the comment (HTTP ${response.status})`);
}

/** The cost of the committed workloads, and what this pull request does to it. */
async function reportCost({ root, models, today }) {
  const file = input('workloads', WORKLOADS);
  const budgetText = input('budget');
  const budget = budgetText === '' ? null : Number(budgetText);
  if (budget !== null && !(Number.isFinite(budget) && budget >= 0))
    throw new Error('budget must be a number of dollars a month, such as 500.');

  const path = join(root, file);
  const pull = pullRequest();
  const token = input('github-token');
  if (!existsSync(path)) {
    // Optional, unless this project said it relies on it: a limit that passes
    // because its file was deleted is not a limit.
    if (budget !== null || file !== WORKLOADS) throw new Error(`There is no ${file}.`);
    return;
  }
  const after = parseWorkloads(readFileSync(path, 'utf8'), file);

  let before = null;
  if (pull && token) {
    try {
      before = await baseWorkloads(token, pull, file);
    } catch (error) {
      console.log(`::warning title=PromptSpend::${escape(`No comparison: ${error.message}.`)}`);
    }
  }

  const result = compareCosts({ before, after, models, today });
  const { title, body } = renderCost(result, { budget });
  console.log(title);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body}\n`);
  output('monthly-cost', result.after.toFixed(2));
  output('monthly-change', result.compared ? (result.after - result.before).toFixed(2) : '');

  if (before !== null && input('comment', 'true') === 'true') {
    try {
      await comment(token, pull, body, JSON.stringify(before) !== JSON.stringify(after));
    } catch (error) {
      // A pull request from a fork gets a read-only token. The table is still in
      // the job summary, so this is no reason to fail someone's build.
      console.log(
        `::warning title=PromptSpend::${escape(`No comment: ${error.message}. The job needs "pull-requests: write", which GitHub does not give pull requests from forks. The table is in the job summary.`)}`,
      );
    }
  }
  if (budget !== null && result.after > budget) {
    console.log(
      `::error title=PromptSpend::${escape(`${usd(result.after)}/month is over the budget of ${usd(budget)}/month.`)}`,
    );
    process.exitCode = 1;
  }
}

async function main() {
  const root = process.env.GITHUB_WORKSPACE || process.cwd();
  const api = input('api', 'https://promptspend.dev').replace(/\/+$/, '');
  const lockfile = input('lockfile', 'promptspend.lock.json');
  const failOn = parseList(input('fail-on', 'change,retired')).filter((v) => v !== 'none');
  const update = input('update', 'false') === 'true';
  const today = new Date().toISOString().slice(0, 10);

  const response = await fetch(`${api}/v1/models?aliases=include`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`${api}/v1/models answered HTTP ${response.status}.`);
  const catalog = await response.json();
  if (!Array.isArray(catalog?.models)) throw new Error(`${api}/v1/models did not return a model list.`);
  const ids = new Set(catalog.models.map((m) => m.id));

  await reportCost({ root, models: catalog.models, today });

  const lockPath = join(root, lockfile);
  const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : null;

  let watched = parseList(input('models'));
  if (watched.length === 0) watched = [...scan(root, ids, lockfile)];
  // A model the project stopped using drops out of the lockfile on update; until
  // then it is still checked, because the lockfile says the project depends on it.
  if (!update && lock?.models) watched = [...new Set([...watched, ...Object.keys(lock.models)])];
  if (watched.length === 0) {
    console.log('::warning::No model ids found. Set the models input to the ids your code calls.');
    return;
  }

  const result = evaluate({ lock: update ? null : lock, models: catalog.models, watched, failOn, today });
  const wrote = update || lock === null;
  if (wrote) writeFileSync(lockPath, `${JSON.stringify(result.lock, null, 2)}\n`);

  for (const message of result.warnings) console.log(`::warning title=PromptSpend::${escape(message)}`);
  for (const message of result.failures) console.log(`::error title=PromptSpend::${escape(message)}`);
  if (lock === null && !update)
    console.log(`::notice title=PromptSpend::${escape(`No ${lockfile} yet; wrote one. Commit it.`)}`);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, renderSummary(result, { lockfile, wrote }));

  output('models', result.rows.map((r) => r.id).join(','));
  output(
    'changed',
    result.rows
      .filter((r) => r.state === 'changed')
      .map((r) => r.id)
      .join(','),
  );
  output(
    'retired',
    result.rows
      .filter((r) => r.state === 'retired')
      .map((r) => r.id)
      .join(','),
  );
  output('lockfile-written', String(wrote));

  console.log(`Checked ${result.rows.length} model(s) against ${api}: ${result.failures.length} failing.`);
  if (result.failures.length > 0 && !update) process.exitCode = 1;
}

main().catch((error) => {
  console.log(`::error title=PromptSpend::${escape(error instanceof Error ? error.message : String(error))}`);
  process.exitCode = 1;
});
