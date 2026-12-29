import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, run by the deploy workflow without an install
import { filesToKeep, keepPreviousAssets, LIST, MAX_KEPT } from './keep-previous-assets.mjs';

const NOW = new Date('2026-12-29T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

describe('which old files stay', () => {
  it('starts the clock for a file this release drops, and lets an older one go', () => {
    const files = { 'a-new.js': null, 'a-old.js': null, 'b.js': daysAgo(2), 'c.js': daysAgo(3) };
    expect(filesToKeep({ files }, ['a-new.js'], NOW)).toEqual({
      'a-old.js': NOW.toISOString(),
      'b.js': daysAgo(2),
    });
  });

  it('ignores a name that is not a plain file, a date it cannot read, and a runaway list', () => {
    const files = { '../index.html': null, 'x/y.js': null, '.env': null, 'd.js': 'soon', 'e.js': 7 };
    expect(filesToKeep({ files }, [], NOW)).toEqual({});
    expect(filesToKeep('nope', [], NOW)).toEqual({});
    const many = Object.fromEntries(Array.from({ length: MAX_KEPT + 1 }, (_, i) => [`f${i}.js`, null]));
    expect(filesToKeep({ files: many }, [], NOW)).toEqual({});
  });
});

describe('a release', () => {
  let dist: string;
  beforeEach(async () => {
    dist = await mkdtemp(join(tmpdir(), 'promptspend-dist-'));
    await mkdir(join(dist, 'assets'));
    await writeFile(join(dist, 'assets', 'app-2.js'), 'two');
  });
  afterEach(() => rm(dist, { recursive: true, force: true }));

  const run = (live: Record<string, string>) =>
    keepPreviousAssets({
      dist,
      site: 'https://site.test',
      now: NOW,
      log: () => {},
      get: async (url: string) => {
        const body = live[new URL(url).pathname];
        return body === undefined ? new Response('', { status: 404 }) : new Response(body);
      },
    });
  const list = async () => JSON.parse(await readFile(join(dist, LIST), 'utf8'));

  it('carries the last release’s files along and leaves its own alone', async () => {
    await run({
      [`/${LIST}`]: JSON.stringify({ files: { 'app-1.js': null, 'app-2.js': null, 'gone.js': null } }),
      '/assets/app-1.js': 'one',
      '/assets/app-2.js': 'not this',
    });
    expect((await readdir(join(dist, 'assets'))).sort()).toEqual(['app-1.js', 'app-2.js']);
    expect(await readFile(join(dist, 'assets', 'app-2.js'), 'utf8')).toBe('two');
    expect(await list()).toEqual({ files: { 'app-2.js': null, 'app-1.js': NOW.toISOString() } });
  });

  it('goes ahead when the live site has no list or cannot be reached', async () => {
    await run({});
    expect(await list()).toEqual({ files: { 'app-2.js': null } });
    await keepPreviousAssets({
      dist,
      site: 'https://site.test',
      now: NOW,
      log: () => {},
      get: () => Promise.reject(new Error('offline')),
    });
    expect(await list()).toEqual({ files: { 'app-2.js': null } });
  });

  it('happens in the packaging job, before the site is packed', () => {
    const workflow = readFileSync(resolve(__dirname, '../.github/workflows/deploy.yml'), 'utf8');
    const step = workflow.indexOf('node scripts/keep-previous-assets.mjs dist');
    expect(step).toBeGreaterThan(workflow.indexOf('name: site'));
    expect(step).toBeLessThan(workflow.indexOf('actions/upload-pages-artifact'));
  });
});
