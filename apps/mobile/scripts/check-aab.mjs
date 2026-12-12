#!/usr/bin/env node
/**
 * Reports two Google Play product requirements for a built Android App Bundle:
 *
 * - 16 KB memory pages (updates must support them from 2027-02-01): every
 *   64-bit native library's loadable segments must be aligned to 16 KB or more.
 * - Code size (from 2027-02-15): an app with more than 10 MB of DEX code must
 *   be shrunk by R8 by at least 25%.
 *
 * Usage: node scripts/check-aab.mjs path/to/app.aab
 * Prints a Markdown summary (also appended to $GITHUB_STEP_SUMMARY when set)
 * and exits 1 only if a 64-bit library is not 16 KB aligned.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const aab = process.argv[2];
if (!aab) {
  console.error('usage: node scripts/check-aab.mjs path/to/app.aab');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'aab-'));
execFileSync('unzip', ['-q', '-o', aab, '-d', dir]);

function walk(root) {
  const out = [];
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}
const files = walk(dir);

const dexBytes = files
  .filter((f) => /\/dex\/[^/]+\.dex$/.test(f))
  .reduce((sum, f) => sum + statSync(f).size, 0);

/** Smallest alignment of the PT_LOAD segments of a 64-bit little-endian ELF file. */
function minLoadAlign(path) {
  const b = readFileSync(path);
  if (b.readUInt32BE(0) !== 0x7f454c46 || b[4] !== 2) return null;
  const phoff = Number(b.readBigUInt64LE(0x20));
  const phentsize = b.readUInt16LE(0x36);
  const phnum = b.readUInt16LE(0x38);
  let min = Infinity;
  for (let i = 0; i < phnum; i += 1) {
    const at = phoff + i * phentsize;
    if (b.readUInt32LE(at) !== 1) continue;
    min = Math.min(min, Number(b.readBigUInt64LE(at + 0x30)));
  }
  return Number.isFinite(min) ? min : null;
}

const libs = files.filter((f) => /\/lib\/(arm64-v8a|x86_64)\/[^/]+\.so$/.test(f));
const misaligned = [];
for (const lib of libs) {
  const align = minLoadAlign(lib);
  if (align !== null && align < 16384) misaligned.push(`${relative(dir, lib)} (${align} bytes)`);
}

const mb = (n) => (n / 1024 / 1024).toFixed(2);
const lines = [
  '### Google Play product requirements',
  `- DEX code: ${mb(dexBytes)} MB${dexBytes > 10 * 1024 * 1024 ? ' (over 10 MB: R8 shrinking of at least 25% is required from 2027-02-15)' : ' (under the 10 MB line, so the R8 rule does not apply)'}`,
  `- 64-bit native libraries checked: ${libs.length}`,
  misaligned.length
    ? `- **Not 16 KB aligned (${misaligned.length}):** ${misaligned.join(', ')}`
    : '- 16 KB pages: every 64-bit native library is aligned to 16 KB or more',
];
const summary = `${lines.join('\n')}\n`;
process.stdout.write(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
process.exit(misaligned.length ? 1 : 0);
