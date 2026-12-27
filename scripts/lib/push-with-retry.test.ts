import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = resolve(__dirname, '../../.github/scripts/push-with-retry.sh');

/**
 * 2026-12-20: a pull request correcting prices merged seconds before a pricing
 * sync pushed. Both had edited pricing.json, so the replay conflicted and the
 * run failed. These run the real script against real repositories; only `gh` is
 * a stand-in, which records what it was asked to do.
 */
describe('push-with-retry.sh', () => {
  let root: string;
  let job: string;
  let calls: string;

  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' });
  const commit = (cwd: string, file: string, text: string) => {
    writeFileSync(join(cwd, file), text);
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-m', `${file}: ${text}`);
  };
  const clone = (name: string) => {
    git(root, 'clone', '-q', 'origin.git', name);
    const dir = join(root, name);
    git(dir, 'config', 'user.name', 'test');
    git(dir, 'config', 'user.email', 'test@example.com');
    git(dir, 'config', 'core.autocrlf', 'false');
    return dir;
  };
  const push = (env: Record<string, string> = {}) =>
    spawnSync('bash', [script.replaceAll('\\', '/'), 'main'], {
      cwd: job,
      encoding: 'utf8',
      env: {
        ...process.env,
        RESTART_WORKFLOW: '',
        RESTARTED: '',
        GITHUB_RUN_ID: '42',
        CANCEL_WAIT_SECONDS: '0',
        PATH: `${join(root, 'bin')}${delimiter}${process.env.PATH}`,
        ...env,
      },
    });
  const ghCalls = () => (existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : []);
  const published = () => git(root, '--git-dir=origin.git', 'log', '--format=%s', 'main');

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'push-with-retry-'));
    calls = join(root, 'calls.txt');
    mkdirSync(join(root, 'bin'));
    writeFileSync(
      join(root, 'bin', 'gh'),
      `#!/usr/bin/env bash\necho "$*" >> "${calls.replaceAll('\\', '/')}"\n`,
    );
    chmodSync(join(root, 'bin', 'gh'), 0o755);
    git(root, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    const other = clone('other');
    git(other, 'checkout', '-q', '-B', 'main');
    commit(other, 'pricing.json', 'base\n');
    git(other, 'push', '-q', 'origin', 'main');
    job = clone('job');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const mergeMeanwhile = (file: string) => {
    commit(join(root, 'other'), file, 'merged\n');
    git(join(root, 'other'), 'push', '-q', 'origin', 'main');
  };

  it('replays onto newer work that touched other files', () => {
    commit(job, 'pricing.json', 'synced\n');
    mergeMeanwhile('page.ts');
    expect(push({ RESTART_WORKFLOW: 'sync-pricing.yml' }).status).toBe(0);
    expect(published()).toContain('pricing.json: synced');
    expect(ghCalls()).toEqual([]);
  }, 30_000);

  it('starts a fresh run and cancels itself when newer work changed the same file', () => {
    commit(job, 'pricing.json', 'synced\n');
    mergeMeanwhile('pricing.json');
    const result = push({ RESTART_WORKFLOW: 'sync-pricing.yml', RESTARTED: 'false' });
    expect(ghCalls()).toEqual([
      'workflow run sync-pricing.yml --ref main -f restarted=true',
      'run cancel 42',
    ]);
    // Never reported as published, and the merged work is left alone.
    expect(result.status).toBe(1);
    expect(published()).not.toContain('synced');
  }, 30_000);

  it('fails without another restart when a restarted run conflicts, or none was asked for', () => {
    commit(job, 'pricing.json', 'synced\n');
    mergeMeanwhile('pricing.json');
    const cases: Record<string, string>[] = [{ RESTART_WORKFLOW: 'sync-pricing.yml', RESTARTED: 'true' }, {}];
    for (const env of cases) {
      const result = push(env);
      expect(result.status).toBe(1);
      expect(result.stdout).toContain('conflicts with newer work');
    }
    expect(ghCalls()).toEqual([]);
  }, 30_000);

  it('the pricing sync asks for the restart and gives every commit step the token for it', () => {
    const workflow = readFileSync(resolve(__dirname, '../../.github/workflows/sync-pricing.yml'), 'utf8');
    expect(workflow).toContain('RESTART_WORKFLOW: sync-pricing.yml');
    expect(workflow).toContain('RESTARTED: ${{ inputs.restarted }}');
    const steps = workflow
      .split(/\n {6}- /)
      .filter((step) => step.includes('bash .github/scripts/push-with-retry.sh'));
    expect(steps).toHaveLength(3);
    for (const step of steps) expect(step).toContain('GH_TOKEN:');
  });
});
