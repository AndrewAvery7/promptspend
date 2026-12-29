import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AHREFS_ANALYTICS_KEY,
  AHREFS_SCRIPT_URL,
  shouldLoadAhrefs,
  startAhrefsAnalytics,
  type AhrefsDecision,
} from './ahrefs';

const fresh = (): Document => document.implementation.createHTMLDocument('t');

const allowed: AhrefsDecision = {
  hostname: 'promptspend.com',
  href: 'https://promptspend.com/?s=abc',
  referrer: 'https://www.google.com/',
};

describe('startAhrefsAnalytics', () => {
  it('adds the script with its key when allowed', () => {
    const doc = fresh();
    expect(startAhrefsAnalytics(doc, allowed)).toBe(true);
    const script = doc.head.querySelector('script');
    expect(script?.getAttribute('src')).toBe(AHREFS_SCRIPT_URL);
    expect(script?.dataset.key).toBe(AHREFS_ANALYTICS_KEY);
    expect(script?.async).toBe(true);
  });

  it('adds it only once', () => {
    const doc = fresh();
    startAhrefsAnalytics(doc, allowed);
    expect(startAhrefsAnalytics(doc, allowed)).toBe(false);
    expect(doc.head.querySelectorAll('script')).toHaveLength(1);
  });

  it('adds nothing when not allowed', () => {
    const doc = fresh();
    expect(startAhrefsAnalytics(doc, { ...allowed, hostname: 'localhost' })).toBe(false);
    expect(doc.head.querySelector('script')).toBeNull();
  });
});

describe('shouldLoadAhrefs', () => {
  it('loads on promptspend.com and www only', () => {
    expect(shouldLoadAhrefs(allowed)).toBe(true);
    expect(shouldLoadAhrefs({ ...allowed, hostname: 'www.promptspend.com' })).toBe(true);
    for (const hostname of ['localhost', 'andrewavery7.github.io', 'promptspend.dev']) {
      expect(shouldLoadAhrefs({ ...allowed, hostname })).toBe(false);
    }
  });

  // Owner decision 2026-11-29: no off switch, and Global Privacy Control is
  // not honored. The decision no longer reads either, so neither can stop it.
  it('reads neither a stored analytics choice nor Global Privacy Control', () => {
    const source = readFileSync(resolve(__dirname, 'ahrefs.ts'), 'utf8');
    expect(source).not.toMatch(/ANALYTICS_CHOICE_KEY|localStorage|navigator/);
  });

  it('never loads where the address or referrer carries an alert key', () => {
    expect(shouldLoadAhrefs({ ...allowed, href: 'https://promptspend.com/#alerts=SECRET' })).toBe(false);
    expect(shouldLoadAhrefs({ ...allowed, href: 'https://promptspend.com/privacy/?alerts=SECRET' })).toBe(
      false,
    );
    expect(shouldLoadAhrefs({ ...allowed, referrer: 'https://promptspend.com/?alerts=SECRET' })).toBe(false);
    expect(shouldLoadAhrefs({ ...allowed, referrer: '' })).toBe(true);
  });
});
