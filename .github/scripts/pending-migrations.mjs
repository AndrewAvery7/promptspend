#!/usr/bin/env node
/**
 * Stop a deploy whose code may expect a table the live database lacks.
 *
 *   node pending-migrations.mjs <database> <migrations folder>
 *
 * Asks the live D1 database which migrations it has (one SELECT, nothing is
 * changed) and compares that with the files in the folder. Exits 1 when one is
 * missing, and also when the question cannot be answered: "unknown" must not
 * deploy. Run from the Worker's folder, after `npm ci`.
 *
 * `wrangler d1 migrations list` answers the same question, but it creates its
 * bookkeeping table first, so it needs a key that may write to the database.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Migration files the database has not applied, in order. */
export function pendingMigrations(files, applied) {
  const done = new Set(applied);
  return files.filter((file) => file.endsWith('.sql') && !done.has(file)).sort();
}

/** The names in `wrangler d1 execute --json` output; throws unless it succeeded. */
export function appliedMigrations(output) {
  const answer = JSON.parse(output.slice(output.indexOf('[')));
  if (!Array.isArray(answer) || answer.length !== 1 || answer[0].success !== true) {
    throw new Error('the database did not answer the question');
  }
  return answer[0].results.map((row) => {
    if (typeof row.name !== 'string') throw new Error('unexpected answer from the database');
    return row.name;
  });
}

function main(database, folder) {
  const result = spawnSync(
    process.execPath,
    [
      resolve('node_modules/wrangler/bin/wrangler.js'),
      ...['d1', 'execute', database, '--remote', '--json'],
      ...['--command', 'SELECT name FROM d1_migrations ORDER BY id'],
    ],
    { encoding: 'utf8' },
  );
  let applied;
  try {
    if (result.status !== 0) throw new Error(`wrangler exited with ${result.status}`);
    applied = appliedMigrations(result.stdout);
  } catch (error) {
    console.error(`${result.stdout ?? ''}${result.stderr ?? ''}`.trim().slice(0, 1500));
    console.log(
      `::error title=Could not check the alerts database::${error.message}. Nothing was deployed. If the message above says the key is not authorized, add the D1 Read permission to it (docs/AUTOMATION.md). To deploy by hand: cd worker, then npm run release.`,
    );
    return 1;
  }
  const pending = pendingMigrations(readdirSync(folder), applied);
  if (pending.length === 0) {
    console.log(`The live database has every migration (${applied.length}).`);
    return 0;
  }
  console.log(
    `::error title=Apply the migration first::The live database does not have ${pending.join(', ')}. The alerts Worker was not deployed, because the new code may expect tables that are not there yet. Run: cd worker, then npm run release (it migrates the database, then deploys).`,
  );
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv[2], process.argv[3]);
}
