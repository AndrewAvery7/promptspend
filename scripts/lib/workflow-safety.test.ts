import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// @ts-expect-error plain JavaScript, run by the deploy workflow without an install
import { appliedMigrations, pendingMigrations } from '../../.github/scripts/pending-migrations.mjs';

const root = resolve(__dirname, '../..');
const folder = join(root, '.github/workflows');
const workflows = readdirSync(folder)
  .filter((name) => name.endsWith('.yml'))
  .map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8').replaceAll('\r\n', '\n') }));

/** The indented block that follows each line matching `start`. */
function blocks(text: string, start: RegExp): string[] {
  const lines = text.split('\n');
  return lines.flatMap((line, at) => {
    if (!start.test(line)) return [];
    const indent = line.search(/\S/);
    const body = [line];
    for (const next of lines.slice(at + 1)) {
      if (next.trim() !== '' && next.search(/\S/) <= indent) break;
      body.push(next);
    }
    return [body.join('\n')];
  });
}

/**
 * The workflows hold the keys that publish the site, the Workers and the app.
 * These are the rules that keep other people's code away from them.
 */
describe('workflow safety', () => {
  it.each(workflows)('$name pins every action to a commit', ({ text }) => {
    for (const [, action] of text.matchAll(/^\s*(?:- )?uses: (\S+)/gm)) {
      if (action!.startsWith('./')) continue;
      expect(action).toMatch(/@[0-9a-f]{40}$/);
    }
  });

  it.each(workflows)('$name gives secrets to single steps, not whole jobs', ({ text }) => {
    // An `env:` at workflow or job level reaches `npm ci`, the build and the tests.
    const shared = [...blocks(text, /^env:/), ...blocks(text, /^ {4}env:/)].join('\n');
    expect(shared).not.toMatch(/secrets\./);
  });

  it.each(workflows)('$name runs no package straight from the registry', ({ text }) => {
    const code = text.replace(/^\s*#.*$/gm, '');
    expect(code).not.toMatch(/npx (--yes|-y)\b/);
    expect(code).not.toMatch(/npx [^\n]*@(latest|\d)/);
  });

  it.each(workflows)('$name installs without running install scripts', ({ text }) => {
    for (const [line] of text.matchAll(/^.*\bnpm ci\b.*$/gm)) {
      if (/^\s*#/.test(line)) continue;
      expect(line).toContain('--ignore-scripts');
    }
  });

  // freshness.yml belongs to the pricing pipeline and still pastes one value.
  it.each(workflows.filter(({ name }) => name !== 'freshness.yml'))(
    '$name never pastes an input or a step result into a script',
    ({ text }) => {
      const scripts = blocks(text, /^\s+(- )?run: /).join('\n');
      expect(scripts).not.toMatch(/\$\{\{\s*(inputs|github\.event|steps|needs)\./);
    },
  );

  it('waits a week before proposing a new release of any dependency', () => {
    const config = readFileSync(join(root, '.github/dependabot.yml'), 'utf8');
    const entries = config.match(/package-ecosystem:/g)!.length;
    expect(config.match(/cooldown:\s+default-days: 7/g)).toHaveLength(entries);
  });

  it('names an exact version wherever a config starts our own package', () => {
    expect(readFileSync(join(root, '.codex/config.toml'), 'utf8')).toMatch(
      /"@promptspend\/mcp@\d+\.\d+\.\d+"/,
    );
  });

  it('publishes to npm from a job that installs and builds nothing', () => {
    const text = workflows.find(({ name }) => name === 'publish-npm.yml')!.text;
    const holders = blocks(text, /^ {2}(pack|publish):/).filter((job) => job.includes('id-token: write'));
    expect(holders).toHaveLength(1);
    expect(holders[0]).not.toMatch(/npm (ci|install|run|rebuild)|checkout@/);
  });
});

describe('the migration check before an alerts deploy', () => {
  const answer = (names: string[]) =>
    `[{"results":${JSON.stringify(names.map((name) => ({ name })))},"success":true,"meta":{}}]`;

  it('finds a migration the live database lacks, however old the push that added it', () => {
    const applied = appliedMigrations(answer(['0001_a.sql', '0002_b.sql']));
    expect(pendingMigrations(['0003_c.sql', '0001_a.sql', '0002_b.sql', 'README.md'], applied)).toEqual([
      '0003_c.sql',
    ]);
    expect(pendingMigrations(['0001_a.sql'], applied)).toEqual([]);
  });

  it('treats an unclear answer as a reason to stop', () => {
    expect(() => appliedMigrations('')).toThrow();
    expect(() => appliedMigrations('{"error":{"text":"not authorized"}}')).toThrow();
    expect(() => appliedMigrations('[{"results":[],"success":false}]')).toThrow();
    expect(() => appliedMigrations('[{"results":[{"id":1}],"success":true}]')).toThrow();
  });

  it('runs before every alerts deploy, whatever started it', () => {
    const text = workflows.find(({ name }) => name === 'deploy-services.yml')!.text;
    const job = blocks(text, /^ {2}alerts:/)[0]!;
    expect(job).toContain('pending-migrations.mjs promptspend-alerts migrations');
    expect(job.indexOf('pending-migrations.mjs')).toBeLessThan(job.indexOf('run: npm run deploy'));
  });
});
