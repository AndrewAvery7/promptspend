import { afterEach, describe, expect, it } from 'vitest';
import { ANALYTICS_CHOICE_KEY } from './config';
import { GA_SCRIPT_URL } from './ga';
import { startAnalytics, type AnalyticsEnvironment } from './notice';

/** A page on the given host. jsdom's own window is always localhost, so the
 *  host and the browser's privacy signal are supplied rather than real. */
function environment(
  options: { hostname?: string; requiresConsent?: boolean; gpc?: boolean; enabled?: boolean } = {},
): AnalyticsEnvironment & { window: Window & { dataLayer?: unknown[] } } {
  const fakeWindow = {
    location: { hostname: options.hostname ?? 'promptspend.com' },
    navigator: { globalPrivacyControl: options.gpc ?? false },
  } as unknown as Window;
  return {
    window: fakeWindow,
    document,
    storage: localStorage,
    // The behavior under test is the running one; the pause has its own tests below.
    enabled: options.enabled ?? true,
    requiresConsent: options.requiresConsent ?? false,
    privacyHref: '/privacy/',
  };
}

const notice = () => document.querySelector<HTMLElement>('.ga-notice');
const gtagLoaded = () => document.head.querySelector(`script[src="${GA_SCRIPT_URL}"]`) !== null;
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === name);

afterEach(() => {
  document.body.innerHTML = '';
  document.head.querySelectorAll('script').forEach((script) => script.remove());
  localStorage.clear();
});

describe('the pause: Google Analytics switched off', () => {
  it('loads nothing and shows no notice, on promptspend.com and anywhere else', () => {
    for (const hostname of ['promptspend.com', 'www.promptspend.com', 'localhost']) {
      startAnalytics(environment({ enabled: false, hostname }));
      expect(gtagLoaded()).toBe(false);
      expect(notice()).toBeNull();
    }
  });

  it('tells Google Analytics to stay off on promptspend.com, so an old tab cannot report', () => {
    const env = environment({ enabled: false });
    startAnalytics(env);
    expect((env.window as unknown as Record<string, unknown>)['ga-disable-G-P27XJ53BH9']).toBe(true);
  });

  it("does not touch the visitor's saved answer to the old notice", () => {
    localStorage.setItem(ANALYTICS_CHOICE_KEY, 'dismissed');
    startAnalytics(environment({ enabled: false }));
    expect(localStorage.getItem(ANALYTICS_CHOICE_KEY)).toBe('dismissed');
  });
});

describe('the default: Google Analytics for everyone, with no notice', () => {
  it("clears the first property's leftover cookie and keeps the current ones", () => {
    document.cookie = '_ga_08GFGLY4VD=GS1.1.old; path=/';
    document.cookie = '_ga_P27XJ53BH9=GS1.1.new; path=/';
    startAnalytics(environment({ hostname: 'localhost' }));
    expect(document.cookie).toContain('_ga_08GFGLY4VD');
    startAnalytics(environment());
    expect(document.cookie).not.toContain('_ga_08GFGLY4VD');
    expect(document.cookie).toContain('_ga_P27XJ53BH9');
    document.cookie = '_ga_P27XJ53BH9=; Max-Age=0; path=/';
  });

  it('loads gtag.js and shows no notice', () => {
    startAnalytics(environment());
    expect(gtagLoaded()).toBe(true);
    expect(notice()).toBeNull();
    expect(button('OK')).toBeUndefined();
    expect(button('Turn off')).toBeUndefined();
  });

  it('leaves a visitor who said OK to the old notice running', () => {
    localStorage.setItem(ANALYTICS_CHOICE_KEY, 'dismissed');
    startAnalytics(environment());
    expect(gtagLoaded()).toBe(true);
    expect(notice()).toBeNull();
  });

  // Owner decision 2026-11-29: the off switch is gone, and an old Turn off is
  // ignored rather than honored for ever.
  it('loads for a visitor who turned it off with the retired control', () => {
    localStorage.setItem(ANALYTICS_CHOICE_KEY, 'declined');
    startAnalytics(environment());
    expect(gtagLoaded()).toBe(true);
    expect(notice()).toBeNull();
  });

  it('does nothing at all away from promptspend.com', () => {
    startAnalytics(environment({ hostname: 'localhost' }));
    expect(gtagLoaded()).toBe(false);
    expect(notice()).toBeNull();
  });

  it('loads for a browser that sends Global Privacy Control (owner decision 2026-11-29: not honored)', () => {
    startAnalytics(environment({ gpc: true }));
    expect(gtagLoaded()).toBe(true);
    expect(notice()).toBeNull();
  });
});

describe('the switch: consent required', () => {
  it('loads nothing from Google until Accept, and asks with Accept and Decline', () => {
    startAnalytics(environment({ requiresConsent: true }));
    expect(gtagLoaded()).toBe(false);
    expect(notice()!.textContent).toContain('would like to use Google Analytics cookies');
    expect(notice()!.textContent).toContain('Nothing from Google loads unless you accept');
    expect(button('OK')).toBeUndefined();

    button('Accept')!.click();
    expect(gtagLoaded()).toBe(true);
    expect(notice()).toBeNull();
    expect(localStorage.getItem(ANALYTICS_CHOICE_KEY)).toBe('accepted');
  });

  it('Decline loads nothing and stops asking', () => {
    startAnalytics(environment({ requiresConsent: true }));
    button('Decline')!.click();
    expect(gtagLoaded()).toBe(false);
    startAnalytics(environment({ requiresConsent: true }));
    expect(notice()).toBeNull();
    expect(gtagLoaded()).toBe(false);
  });

  it('asks again someone who had only dismissed the default notice', () => {
    localStorage.setItem(ANALYTICS_CHOICE_KEY, 'dismissed');
    startAnalytics(environment({ requiresConsent: true }));
    expect(gtagLoaded()).toBe(false);
    expect(notice()).not.toBeNull();
  });
});

describe('the retired control on the privacy page', () => {
  it('draws nothing where the old control used to be, and offers no off button', () => {
    document.body.innerHTML = `<div id="analytics-choice"><p>old page</p></div>`;
    startAnalytics(environment());
    expect(document.getElementById('analytics-choice')!.textContent).toBe('old page');
    expect(button('Turn off Google Analytics')).toBeUndefined();
  });
});
