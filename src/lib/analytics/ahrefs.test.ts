import { describe, expect, it } from 'vitest';
import { AHREFS_ANALYTICS_KEY, AHREFS_SCRIPT_URL, startAhrefsAnalytics } from './ahrefs';

const fresh = (): Document => document.implementation.createHTMLDocument('t');

describe('startAhrefsAnalytics', () => {
  it('adds the script with its key on promptspend.com', () => {
    const doc = fresh();
    expect(startAhrefsAnalytics(doc, 'promptspend.com')).toBe(true);
    const script = doc.head.querySelector('script');
    expect(script?.getAttribute('src')).toBe(AHREFS_SCRIPT_URL);
    expect(script?.dataset.key).toBe(AHREFS_ANALYTICS_KEY);
    expect(script?.async).toBe(true);
  });

  it('adds it only once', () => {
    const doc = fresh();
    startAhrefsAnalytics(doc, 'www.promptspend.com');
    expect(startAhrefsAnalytics(doc, 'www.promptspend.com')).toBe(false);
    expect(doc.head.querySelectorAll('script')).toHaveLength(1);
  });

  it('does nothing anywhere else', () => {
    for (const host of ['localhost', 'andrewavery7.github.io', 'promptspend.dev']) {
      const doc = fresh();
      expect(startAhrefsAnalytics(doc, host)).toBe(false);
      expect(doc.head.querySelector('script')).toBeNull();
    }
  });
});
