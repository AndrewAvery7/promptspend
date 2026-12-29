import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  alertsLinkToken,
  captureAlertsLinkToken,
  forgetAlertsLinkToken,
  restartOnAlertsLink,
} from './link-token';

afterEach(() => {
  forgetAlertsLinkToken();
  window.history.replaceState(null, '', '/');
});

describe('the emailed preferences link key', () => {
  it('leaves the address bar at once and keeps the rest of the address', () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5&alerts=PRIVATE-KEY&t=6#data');
    expect(captureAlertsLinkToken()).toBe('PRIVATE-KEY');
    expect(window.location.href).not.toContain('PRIVATE-KEY');
    expect(window.location.search).toBe('?m=claude-sonnet-5&t=6');
    expect(window.location.hash).toBe('#data');
  });

  it('is read from after the #, where no server ever sees it', () => {
    window.history.replaceState(null, '', '/?m=claude-sonnet-5#alerts=PRIVATE.KEY-1_2');
    expect(captureAlertsLinkToken()).toBe('PRIVATE.KEY-1_2');
    expect(window.location.href).not.toContain('PRIVATE');
    expect(window.location.search).toBe('?m=claude-sonnet-5');
  });

  it('leaves the site’s own #views alone', () => {
    window.history.replaceState(null, '', '/#alerts');
    expect(captureAlertsLinkToken()).toBeNull();
    expect(window.location.hash).toBe('#alerts');
  });

  it('loads the page again when a link is opened in a tab already on the site', () => {
    const reload = vi.fn();
    const stop = restartOnAlertsLink(reload);
    window.history.replaceState(null, '', '/#compare');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(reload).not.toHaveBeenCalled();
    window.history.replaceState(null, '', '/#alerts=PRIVATE-KEY');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(reload).toHaveBeenCalledOnce();
    stop();
  });

  it('is still held for the alerts panel after the address is clean, until it is forgotten', () => {
    window.history.replaceState(null, '', '/?alerts=PRIVATE-KEY');
    captureAlertsLinkToken();
    expect(alertsLinkToken()).toBe('PRIVATE-KEY');
    forgetAlertsLinkToken();
    expect(alertsLinkToken()).toBeNull();
  });

  it('is null when the page was not opened from such a link', () => {
    window.history.replaceState(null, '', '/?m=a');
    expect(captureAlertsLinkToken()).toBeNull();
    expect(window.location.search).toBe('?m=a');
  });
});
