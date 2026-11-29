/**
 * The website's Google Analytics start-up, and its consent-mode notice.
 *
 * Plain DOM rather than a React component, because the same few lines have to
 * run on three kinds of page - the calculator, the Receipt page and every
 * generated page (through the site header's script) - and only one of those
 * owns a React tree that covers the whole page. Called once per page by
 * `startAnalytics()` from each entry point.
 *
 * The notice shows only when the switch in `config.ts` asks for consent
 * (it has been off since 2026-10-30): small, at the foot of the window, never
 * taking focus, naming the privacy page, with Accept / Decline. Without it,
 * Google Analytics simply loads: the privacy page's on/off control and the
 * footer's "Your privacy choices" link were removed on 2026-11-29 (owner
 * decision), and Global Privacy Control is not honored.
 */
import { ANALYTICS_REQUIRES_CONSENT, GA_HOSTNAMES, GOOGLE_ANALYTICS_ENABLED } from './config';
import {
  clearRetiredStreamCookies,
  disableGoogleAnalytics,
  loadGoogleAnalytics,
  readChoice,
  shouldLoad,
  shouldShowNotice,
  writeChoice,
  type AnalyticsChoice,
  type GtagWindow,
  type LoadDecision,
  type ScriptTiming,
} from './ga';
import '@/styles/analytics.css';

export interface AnalyticsEnvironment {
  window: Window;
  document: Document;
  storage: Storage | undefined;
  /** False while Google Analytics is paused (`GOOGLE_ANALYTICS_ENABLED`): load nothing, show nothing. */
  enabled: boolean;
  requiresConsent: boolean;
  /** Where the privacy page is, for the notice's link. */
  privacyHref: string;
}

function defaultEnvironment(): AnalyticsEnvironment {
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
  } catch {
    storage = undefined;
  }
  return {
    window,
    document,
    storage,
    enabled: GOOGLE_ANALYTICS_ENABLED,
    requiresConsent: ANALYTICS_REQUIRES_CONSENT,
    privacyHref: `${import.meta.env.BASE_URL}privacy/`,
  };
}

function decision(env: AnalyticsEnvironment): LoadDecision {
  return {
    hostname: env.window.location.hostname,
    choice: readChoice(env.storage),
    requiresConsent: env.requiresConsent,
  };
}

const gtagWindow = (env: AnalyticsEnvironment) => env.window as unknown as GtagWindow;

function element<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Draw the notice at the foot of the page. */
export function showNotice(env: AnalyticsEnvironment): HTMLElement {
  const doc = env.document;
  const notice = element(doc, 'section', 'ga-notice');
  notice.setAttribute('aria-label', 'Analytics notice');

  const text = element(
    doc,
    'p',
    'ga-notice__text',
    'PromptSpend would like to use Google Analytics cookies to count visits. Nothing from Google loads unless you accept. Google would get the page you are on, never text you paste, and could use the visit for its advertising features. ',
  );
  const link = element(doc, 'a', 'ga-notice__link', 'Privacy policy');
  link.href = env.privacyHref;
  text.append(link);

  const actions = element(doc, 'div', 'ga-notice__actions');
  const choose = (choice: AnalyticsChoice) => () => {
    writeChoice(env.storage, choice);
    notice.remove();
    if (choice === 'accepted') loadGoogleAnalytics(gtagWindow(env), doc);
    if (choice === 'declined') disableGoogleAnalytics(gtagWindow(env), doc, env.window.location.hostname);
  };
  const buttons: [string, AnalyticsChoice][] = [
    ['Accept', 'accepted'],
    ['Decline', 'declined'],
  ];
  for (const [label, choice] of buttons) {
    const button = element(
      doc,
      'button',
      choice === 'declined' ? 'ga-notice__button ga-notice__button--quiet' : 'ga-notice__button',
      label,
    );
    button.type = 'button';
    button.addEventListener('click', choose(choice));
    actions.append(button);
  }

  notice.append(text, actions);
  doc.body.append(notice);
  return notice;
}

/**
 * While Google Analytics is paused: load nothing, show nothing, and clear the
 * `_ga` cookies an earlier visit left on the site's own address. This is the
 * same cleanup the consent notice's Decline does, and it touches no other cookie.
 */
function retireAnalytics(env: AnalyticsEnvironment): void {
  const hostname = env.window.location.hostname;
  if (GA_HOSTNAMES.includes(hostname)) disableGoogleAnalytics(gtagWindow(env), env.document, hostname);
}

/**
 * Run once per page: load Google Analytics if allowed, and show the notice if
 * due. `scriptTiming` says when gtag.js itself is added (see `ScriptTiming`);
 * the page view is queued at once regardless.
 */
export function startAnalytics(
  env: AnalyticsEnvironment = defaultEnvironment(),
  scriptTiming?: ScriptTiming,
): void {
  if (!env.enabled) {
    retireAnalytics(env);
    return;
  }
  const hostname = env.window.location.hostname;
  if (GA_HOSTNAMES.includes(hostname)) clearRetiredStreamCookies(env.document, hostname);
  const d = decision(env);
  if (shouldLoad(d)) loadGoogleAnalytics(gtagWindow(env), env.document, scriptTiming);
  if (shouldShowNotice(d)) showNotice(env);
}
