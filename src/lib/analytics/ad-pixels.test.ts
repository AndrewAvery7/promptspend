import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AD_PIXEL_CONNECT_ORIGINS,
  AD_PIXEL_IMG_ORIGINS,
  AD_PIXEL_SCRIPT_ORIGINS,
  LINKEDIN_PARTNER_ID,
  LINKEDIN_SCRIPT_URL,
  META_PIXEL_ID,
  META_SCRIPT_URL,
  shouldLoadAdPixels,
  startAdPixels,
  type AdPixelDecision,
  type AdPixelWindow,
} from './ad-pixels';

const fresh = (): Document => document.implementation.createHTMLDocument('t');

const allowed: AdPixelDecision = {
  hostname: 'promptspend.com',
  href: 'https://promptspend.com/?m=gpt-5.4',
  referrer: 'https://www.google.com/',
};

describe('startAdPixels', () => {
  it('queues exactly a Meta page view, with automatic configuration off, then adds both tags', () => {
    const doc = fresh();
    const win: AdPixelWindow = {};
    expect(startAdPixels(doc, win, allowed)).toBe(true);
    expect(win.fbq?.queue).toEqual([
      ['set', 'autoConfig', false, META_PIXEL_ID],
      ['init', META_PIXEL_ID],
      ['track', 'PageView'],
    ]);
    expect(win._linkedin_partner_id).toBe(LINKEDIN_PARTNER_ID);
    expect(win._linkedin_data_partner_ids).toEqual([LINKEDIN_PARTNER_ID]);
    expect([...doc.head.querySelectorAll('script')].map((s) => s.getAttribute('src'))).toEqual([
      META_SCRIPT_URL,
      LINKEDIN_SCRIPT_URL,
    ]);
  });

  it('adds them only once per page', () => {
    const doc = fresh();
    const win: AdPixelWindow = {};
    startAdPixels(doc, win, allowed);
    expect(startAdPixels(doc, win, allowed)).toBe(false);
    expect(doc.head.querySelectorAll('script')).toHaveLength(2);
    expect(win.fbq?.queue).toHaveLength(3);
  });

  it('adds and defines nothing when not allowed', () => {
    const doc = fresh();
    const win: AdPixelWindow = {};
    expect(startAdPixels(doc, win, { ...allowed, hostname: 'localhost' })).toBe(false);
    expect(doc.head.querySelector('script')).toBeNull();
    expect(win.fbq).toBeUndefined();
    expect(win._linkedin_partner_id).toBeUndefined();
  });
});

describe('shouldLoadAdPixels', () => {
  it('loads on promptspend.com and www only', () => {
    expect(shouldLoadAdPixels(allowed)).toBe(true);
    expect(shouldLoadAdPixels({ ...allowed, hostname: 'www.promptspend.com' })).toBe(true);
    for (const hostname of ['localhost', 'andrewavery7.github.io', 'promptspend.dev']) {
      expect(shouldLoadAdPixels({ ...allowed, hostname })).toBe(false);
    }
  });

  it('never loads where the address or referrer carries an alert key', () => {
    expect(shouldLoadAdPixels({ ...allowed, href: 'https://promptspend.com/privacy/?alerts=SECRET' })).toBe(
      false,
    );
    expect(shouldLoadAdPixels({ ...allowed, referrer: 'https://promptspend.com/?alerts=SECRET' })).toBe(
      false,
    );
  });

  it('sends page views only: no advanced matching, no custom events, no stored choice or GPC read', () => {
    const source = readFileSync(resolve(__dirname, 'ad-pixels.ts'), 'utf8');
    const calls = [...source.matchAll(/win\.fbq\('([a-zA-Z]+)'/g)].map((m) => m[1]);
    expect(calls).toEqual(['set', 'init', 'track']);
    expect(source).toContain("win.fbq('init', META_PIXEL_ID);");
    expect(source).not.toMatch(/fbq\('init', META_PIXEL_ID, /);
    expect(source).not.toMatch(/lintrk\('track'|ANALYTICS_CHOICE_KEY|localStorage|navigator\./);
  });

  it("admits exactly the hosts Meta's and LinkedIn's tags were seen to use", () => {
    expect(AD_PIXEL_SCRIPT_ORIGINS).toEqual(['https://connect.facebook.net', 'https://snap.licdn.com']);
    expect(AD_PIXEL_CONNECT_ORIGINS).toEqual(['https://www.facebook.com', 'https://px.ads.linkedin.com']);
    expect(AD_PIXEL_IMG_ORIGINS).toEqual(['https://www.facebook.com', 'https://px.ads.linkedin.com']);
  });
});
