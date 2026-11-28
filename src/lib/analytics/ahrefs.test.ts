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
  choice: null,
  globalPrivacyControl: false,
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
    expect(startAhrefsAnalytics(doc, { ...allowed, globalPrivacyControl: true })).toBe(false);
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

  it('obeys the privacy page off switch and Global Privacy Control', () => {
    expect(shouldLoadAhrefs({ ...allowed, choice: 'declined' })).toBe(false);
    expect(shouldLoadAhrefs({ ...allowed, globalPrivacyControl: true })).toBe(false);
    expect(shouldLoadAhrefs({ ...allowed, choice: 'accepted' })).toBe(true);
  });

  it('never loads where the address or referrer carries an alert key', () => {
    expect(shouldLoadAhrefs({ ...allowed, href: 'https://promptspend.com/privacy/?alerts=SECRET' })).toBe(
      false,
    );
    expect(shouldLoadAhrefs({ ...allowed, referrer: 'https://promptspend.com/?alerts=SECRET' })).toBe(false);
    expect(shouldLoadAhrefs({ ...allowed, referrer: '' })).toBe(true);
  });
});
