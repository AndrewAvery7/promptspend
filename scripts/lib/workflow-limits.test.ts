import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = resolve(__dirname, '../../.github/workflows');
const read = (file: string): string => readFileSync(join(DIR, file), 'utf8').replace(/\r\n/g, '\n');

/** Each job's own block, by name. */
function jobs(source: string): Map<string, string> {
  const parts = source
    .slice(source.indexOf('\njobs:\n') + '\njobs:\n'.length)
    .split(/^ {2}([\w-]+):[ \t]*\n/m)
    .slice(1);
  return new Map(
    parts.flatMap((part, index) => (index % 2 === 0 ? [[part, parts[index + 1] ?? ''] as const] : [])),
  );
}

describe('workflow limits', () => {
  // Without one GitHub waits six hours, and a hung sync blocked every later one.
  it('gives every job that runs steps a time limit', () => {
    const unlimited = readdirSync(DIR)
      .filter((file) => file.endsWith('.yml'))
      .flatMap((file) =>
        [...jobs(read(file))]
          .filter(([, block]) => /^ {4}runs-on:/m.test(block) && !/^ {4}timeout-minutes: \d+$/m.test(block))
          .map(([name]) => `${file} ${name}`),
      );
    expect(unlimited).toEqual([]);
  });
});

describe('the morning sync', () => {
  const sync = jobs(read('sync-pricing.yml'));

  it('counts the day as done only after a run from the morning slot on', () => {
    const created = /--created "([^"]+)"/.exec(sync.get('gate') ?? '')?.[1];
    expect(created).toBe('>=${today}T07:00:00Z');
  });

  it('waits for the live site outside the job that can write to main', () => {
    expect(sync.get('sync')).not.toContain('check-public-api-parity');
    expect(sync.get('live')).toContain('check-public-api-parity');
    // The workflow grants write access to every job that does not say otherwise.
    expect(sync.get('live')).toMatch(/permissions:\n {6}contents: read\n {4}steps:/);
  });

  it('reports success only when the sync and the live site both passed', () => {
    const report = sync.get('report') ?? '';
    expect(report).toContain('needs: [gate, sync, live]');
    expect(report).toContain("needs.sync.result == 'success' && needs.live.result == 'success'");
    expect(report).toMatch(/if: always\(\)/);
  });

  it('starts the deploy before touching the review list, and fails if the list cannot be updated', () => {
    const job = sync.get('sync') ?? '';
    const step = job.split(/\n {6}- /).find((part) => part.includes('review-inbox.ts')) ?? '';
    expect(job.indexOf('gh workflow run deploy.yml')).toBeGreaterThan(-1);
    expect(job.indexOf('gh workflow run deploy.yml')).toBeLessThan(job.indexOf('review-inbox.ts'));
    expect(step).not.toContain('continue-on-error');
  });
});
