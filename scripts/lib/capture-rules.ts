/**
 * The capture rules as every script sees them: data/models-allowlist.json,
 * plus the two files the vendor-wide rules depend on.
 *
 * - data/feed-start-line.json: the feed keys that existed when vendor-wide
 *   capture began (2026-12-02), each decided once. A maker rule never captures
 *   one of these, so the old rows already in the feed stay out while anything
 *   new is taken the morning it appears.
 * - data/coverage-ignore.json: deliberate exclusions, which the maker rules
 *   respect as well as the gap report.
 *
 * Loaded in one place so the daily sync, the gap check and the tests cannot
 * disagree about what is captured.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Allowlist } from './normalize';

export interface StartLine {
  date: string;
  /** Feed keys (LiteLLM) matched by a maker rule on the start date and decided then. */
  feedKeys: string[];
  /** OpenRouter model ids under a tracked maker that were already listed on the start date. */
  openrouterModels: string[];
  /** OpenRouter vendor slugs already listed on the start date. */
  openrouterVendors: string[];
}

export const START_LINE_PATH = 'data/feed-start-line.json';

export function readStartLine(root: string): StartLine {
  return JSON.parse(readFileSync(resolve(root, START_LINE_PATH), 'utf8')) as StartLine;
}

export function loadCaptureRules(root: string): Allowlist {
  const allowlist = JSON.parse(
    readFileSync(resolve(root, 'data/models-allowlist.json'), 'utf8'),
  ) as Allowlist;
  const ignore = JSON.parse(readFileSync(resolve(root, 'data/coverage-ignore.json'), 'utf8')) as {
    items: { feedKey: string }[];
  };
  return {
    ...allowlist,
    startLine: new Set(readStartLine(root).feedKeys),
    ignore: ignore.items.map((item) => item.feedKey),
  };
}
