import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * The action as a workflow runs it: the real script in its own process, against
 * a stand-in for the catalog and for GitHub.
 */
const BASE = 'a'.repeat(40);
const MARKER = '<!-- promptspend-ai-cost -->';

const catalog = {
  models: [
    { id: 'small', pricing: { input: 1, output: 4 } },
    { id: 'large', pricing: { input: 5, output: 30 } },
  ].map((m) => ({
    ...m,
    displayName: m.id,
    status: 'current',
    provenance: { source: 'vendor', lastVerified: '2026-12-28' },
  })),
};

const workloads = (model: string) =>
  JSON.stringify({
    workloads: [{ name: 'Bot', model, inputTokens: 1000, outputTokens: 500, requestsPerMonth: 100_000 }],
  });

let dir: string;
let server: Server;
let origin: string;
let base: string | null;
let comments: { id: number; user: { type: string }; body: string }[];
let writes: { method: string; url: string; body: string; auth: string | undefined }[];
let writeStatus: number;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'promptspend-action-'));
  base = workloads('small');
  comments = [];
  writes = [];
  writeStatus = 200;
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const url = request.url ?? '';
      const send = (status: number, value: unknown) => {
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(typeof value === 'string' ? value : JSON.stringify(value));
      };
      if (url.startsWith('/v1/models')) return send(200, catalog);
      if (request.method !== 'GET') {
        writes.push({ method: request.method ?? '', url, body, auth: request.headers.authorization });
        return send(writeStatus, {});
      }
      if (url.includes('/contents/')) return base === null ? send(404, {}) : send(200, base);
      if (url.includes('/git/commits/')) return send(200, {});
      if (url.includes('/comments')) return send(200, comments);
      return send(500, {});
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise((done) => server.close(done));
  rmSync(dir, { recursive: true, force: true });
});

async function run(inputs: Record<string, string> = {}) {
  const event = join(dir, 'event.json');
  const output = join(dir, 'output.txt');
  const summary = join(dir, 'summary.md');
  writeFileSync(event, JSON.stringify({ pull_request: { number: 7, base: { sha: BASE } } }));
  writeFileSync(output, '');
  writeFileSync(summary, '');
  const all = { models: 'small', api: origin, 'github-token': 'test-token', ...inputs };
  const child = spawn(process.execPath, [resolve('github-action/index.mjs')], {
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      GITHUB_WORKSPACE: dir,
      GITHUB_EVENT_PATH: event,
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: summary,
      GITHUB_API_URL: origin,
      GITHUB_REPOSITORY: 'owner/repo',
      ...Object.fromEntries(Object.entries(all).map(([k, v]) => [`INPUT_${k.toUpperCase()}`, v])),
    } as NodeJS.ProcessEnv,
  });
  let log = '';
  child.stdout.on('data', (chunk) => (log += chunk));
  child.stderr.on('data', (chunk) => (log += chunk));
  const code = await new Promise((done) => child.on('close', done));
  return { code, log, output: readFileSync(output, 'utf8'), summary: readFileSync(summary, 'utf8') };
}

describe('the action, run as a workflow runs it', () => {
  it('ignores a lockfile name that would add a result of its own', async () => {
    const rates = { rates: { input: 1, output: 4 } };
    writeFileSync(
      join(dir, 'promptspend.lock.json'),
      JSON.stringify({ models: { small: rates, 'small\nchanged=INJECTED': rates, '$(id)': rates } }),
    );
    const { code, output, log } = await run();
    expect(output).toBe('models=small\nchanged=\nretired=\nlockfile-written=false\n');
    expect(log).toContain('2 name(s) that cannot be model ids were ignored.');
    expect(code).toBe(0);
  });

  it('comments the change once, with the workflow token', async () => {
    writeFileSync(join(dir, 'promptspend.workloads.json'), workloads('large'));
    const { code, output, summary } = await run();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      method: 'POST',
      url: '/repos/owner/repo/issues/7/comments',
      auth: 'Bearer test-token',
    });
    const { body } = JSON.parse(writes[0].body);
    expect(body.startsWith(`${MARKER}\n## AI cost change: +$1,700/month (+567%)`)).toBe(true);
    expect(summary).toContain('AI cost change: +$1,700/month (+567%)');
    expect(output).toContain('monthly-cost=2000.00\nmonthly-change=1700.00\n');
    expect(code).toBe(0);
  });

  it('rewrites its own comment, never one a person typed the marker into', async () => {
    writeFileSync(join(dir, 'promptspend.workloads.json'), workloads('large'));
    comments = [
      { id: 1, user: { type: 'User' }, body: `${MARKER} mine` },
      { id: 2, user: { type: 'Bot' }, body: `${MARKER}\nold` },
    ];
    await run();
    expect(writes.map((w) => `${w.method} ${w.url}`)).toEqual(['PATCH /repos/owner/repo/issues/comments/2']);
  });

  it('stays quiet on a pull request that does not touch the workloads', async () => {
    writeFileSync(join(dir, 'promptspend.workloads.json'), workloads('small'));
    await run();
    expect(writes).toEqual([]);
  });

  it('treats a base branch with no file as all new', async () => {
    base = null;
    writeFileSync(join(dir, 'promptspend.workloads.json'), workloads('small'));
    await run();
    expect(JSON.parse(writes[0].body).body).toContain('AI cost change: +$300/month');
  });

  it('fails over the budget, and not because a fork may not comment', async () => {
    writeFileSync(join(dir, 'promptspend.workloads.json'), workloads('large'));
    writeStatus = 403;
    const within = await run({ budget: '2000' });
    expect(within.log).toContain('No comment: could not write the comment (HTTP 403)');
    expect(within.code).toBe(0);
    const over = await run({ budget: '1999' });
    expect(over.log).toContain('$2,000/month is over the budget of $1,999/month.');
    expect(over.code).toBe(1);
  });

  it('fails when a budget is set and the workload file is gone', async () => {
    const { code, log } = await run({ budget: '100' });
    expect(log).toContain('There is no promptspend.workloads.json.');
    expect(code).toBe(1);
  });

  it('does nothing new for a project without workloads', async () => {
    const { code, output } = await run();
    expect(output).toBe('models=small\nchanged=\nretired=\nlockfile-written=true\n');
    expect(writes).toEqual([]);
    expect(code).toBe(0);
  });
});
