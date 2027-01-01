import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_REQUIRES_CONSENT,
  GA_MEASUREMENT_ID,
  GOOGLE_ANALYTICS_ENABLED,
} from '../../src/lib/analytics/config';

/**
 * The logging settings the privacy policy describes, held to what the
 * deployment configuration actually says.
 *
 * The policy tells visitors which services keep request logs and which do not.
 * Those are one-line settings in three wrangler files, and nothing else would
 * notice if somebody turned one back on while debugging: the Worker would
 * start recording alert links, private tokens included, and the policy would
 * keep saying it did not. If a test here fails, change the setting back, or
 * change the privacy page and the README in the same commit.
 */
const read = (relative: string): string => readFileSync(resolve(__dirname, '../..', relative), 'utf8');

describe('the logging settings the privacy policy describes', () => {
  it('keeps per-request logs off on the alerts Worker, whose links carry private tokens', () => {
    expect(read('worker/wrangler.jsonc')).toMatch(/"invocation_logs":\s*false/);
  });

  it('keeps all logging off on the update server', () => {
    const config = read('updates/wrangler.jsonc');
    expect(config).toMatch(/"observability":\s*\{\s*"enabled":\s*false/);
    expect(config).toMatch(/"logpush":\s*false/);
  });

  it('leaves request logs on for the pricing API, which has no secrets in its addresses', () => {
    expect(read('api/wrangler.jsonc')).toMatch(/"observability":\s*\{\s*"enabled":\s*true\s*\}/);
  });

  it('says so on the privacy page', () => {
    const policy = read('src/content/information/privacy.md');
    expect(policy).toContain("alert service's per-request logging is switched off");
    expect(policy).toContain("has Cloudflare's request logging switched on");
    expect(policy).toContain("the update server's logging is switched off");
  });
});

/** Every source file under a directory, skipping dependencies and build output. */
function sources(directory: string): string[] {
  const root = resolve(__dirname, '../..');
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (['node_modules', 'dist', 'coverage', '.expo', 'out'].includes(name)) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(m?[jt]sx?|html|json|jsonc)$/.test(name))
        out.push(relative(root, path).split('\\').join('/'));
    }
  };
  walk(resolve(root, directory));
  return out;
}

/**
 * Google Analytics belongs to the website and, since 2026-10-29 (owner
 * decision), the iOS and Android apps, which report through Firebase from one
 * module only. The extension's listing and the API's docs say they carry no
 * analytics, and the apps' store labels describe exactly which identifiers
 * they send (since 0.2.1 the advertising ID, on iPhone only after App Tracking
 * Transparency allows it), so a Google tag reaching anything else, or the app
 * module changing its settings, would make a published declaration false
 * without anyone editing it.
 */
describe("Google Analytics stays on the website and the apps' one module", () => {
  const GOOGLE_TAG =
    /googletagmanager|google-analytics|analytics\.google|gtag\(|firebase\/analytics|@react-native-firebase\/analytics/i;

  it.each(['mcp/src', 'vscode/src', 'worker/src', 'updates/src'])('is not in %s', (directory) => {
    expect(sources(directory).filter((file) => GOOGLE_TAG.test(read(file)))).toEqual([]);
  });

  // Owner decision 2026-11-29: the developer hub (promptspend.dev/) carries the
  // website's tags too, from api/src/tracking.ts only, with the same IDs.
  it("is in the API Worker only in tracking.ts, with the website's IDs", () => {
    expect(
      sources('api/src').filter((file) => !file.endsWith('.test.ts') && GOOGLE_TAG.test(read(file))),
    ).toEqual(['api/src/tracking.ts']);
    const hub = read('api/src/tracking.ts');
    for (const [file, pattern] of [
      ['src/lib/analytics/config.ts', /GA_MEASUREMENT_ID = '([^']+)'/],
      ['src/lib/analytics/clarity.ts', /CLARITY_PROJECT_ID = '([^']+)'/],
      ['src/lib/analytics/ad-pixels.ts', /META_PIXEL_ID = '([^']+)'/],
      ['src/lib/analytics/ad-pixels.ts', /LINKEDIN_PARTNER_ID = '([^']+)'/],
    ] as const) {
      const id = pattern.exec(read(file))?.[1];
      expect(id, file).toBeTruthy();
      expect(hub.match(pattern)?.[1], file).toBe(id);
    }
    const policy = read('src/content/information/privacy.md');
    expect(policy).toContain('**The developer hub at promptspend.dev.**');
  });

  it('is loaded in the apps only by src/lib/usageStats.ts', () => {
    const holders = sources('apps/mobile/src').filter(
      (file) => !file.includes('/__tests__/') && GOOGLE_TAG.test(read(file)),
    );
    expect(holders).toEqual(['apps/mobile/src/lib/usageStats.ts']);
  });

  it("adds no other analytics or advertising library to the apps' dependencies", () => {
    const { dependencies } = JSON.parse(read('apps/mobile/package.json')) as {
      dependencies: Record<string, string>;
    };
    const tracking = Object.keys(dependencies).filter((name) =>
      /analytics|firebase|segment|amplitude|mixpanel|adjust|appsflyer|branch|admob|ads|clarity|fbsdk|facebook/i.test(
        name,
      ),
    );
    // The Facebook SDK since 0.2.2 (owner decision 2026-11-29), in adTools.ts. Clarity was removed 2026-12-26.
    expect(tracking.sort()).toEqual([
      '@react-native-firebase/analytics',
      '@react-native-firebase/app',
      // Crash reports, from 0.2.7 (owner decision 2026-12-30), in crashReports.ts.
      '@react-native-firebase/crashlytics',
      'react-native-fbsdk-next',
    ]);
    // The one permission library: Apple's App Tracking Transparency prompt (2026-11-29).
    expect(Object.keys(dependencies)).toContain('expo-tracking-transparency');
  });

  // Owner decision 2026-11-29: the advertising ID and Google's ad signals are
  // on in the apps; on iPhone only after App Tracking Transparency says Allow.
  // The other identifiers stay off, and collection still waits for the in-app
  // switch.
  it('sends the advertising ID in the apps, on iPhone only after the tracking prompt allows it', () => {
    const settings = (
      JSON.parse(read('apps/mobile/firebase.json')) as { 'react-native': Record<string, boolean> }
    )['react-native'];
    expect(settings).toMatchObject({
      analytics_auto_collection_enabled: false,
      google_analytics_adid_collection_enabled: true,
      google_analytics_ssaid_collection_enabled: false,
      analytics_idfv_collection_enabled: false,
      google_analytics_registration_with_ad_network_enabled: false,
      // Every launch starts denied; only usageStats.ts grants them (iPhone: after Allow).
      analytics_default_allow_ad_storage: false,
      analytics_default_allow_ad_user_data: false,
      analytics_default_allow_ad_personalization_signals: false,
    });
    const app = read('apps/mobile/app.json');
    expect(app).not.toContain('withoutAdIdSupport');
    expect(app).not.toContain('com.google.android.gms.permission.AD_ID');
    expect(app).toContain('"expo-tracking-transparency"');
    const module = read('apps/mobile/src/lib/usageStats.ts');
    // iPhone: ad consent follows the tracking answer, applied before collection starts.
    expect(module).toContain('return (await module.getTrackingPermissionsAsync()).granted;');
    expect(module).toMatch(
      /if \(on\) await applyConsent\(fb\);\s*else await syncAdTools\(false, false\);\s*if \(!fb\) return;\s*await fb\.mod\.setAnalyticsCollectionEnabled/,
    );
    // Every public statement says so.
    const policy = read('src/content/information/privacy.md');
    expect(policy).toContain("Since version 0.2.1 the app also sends your device's advertising identifier");
    expect(policy).toContain('only if you tap Allow when the app asks whether it may track your activity');
    expect(policy).not.toMatch(/collects no advertising identifier|cross-app tracking/);
    for (const file of [
      'README.md',
      'SECURITY.md',
      'docs/MOBILE.md',
      'docs/ARCHITECTURE.md',
      'src/lib/seo/render.ts',
      'apps/mobile/store/metadata.en-US.json',
      'apps/mobile/src/components/SettingsViews.tsx',
      'apps/mobile/src/lib/helpCenter.ts',
      'apps/mobile/src/app/estimate.tsx',
      'apps/mobile/README.md',
      'docs/MOBILE_LAUNCH_RELEASE.md',
    ]) {
      expect(read(file), file).not.toMatch(
        /no advertising identifier|advertising identifier, or cross-app tracking|or advertising identifier\./i,
      );
    }
    expect(read('docs/STORE_RELEASE_PACKAGE.md')).toContain('Tracking: **Yes, from 0.2.1.**');
  });

  // Owner decisions: the Facebook SDK in the apps from 0.2.2 (2026-11-29), from
  // one module only; Microsoft Clarity and its notice removed (2026-12-26).
  it('loads the Facebook SDK only from adTools.ts, and Clarity nowhere in the apps', () => {
    const SDK = /@microsoft\/react-native-clarity|react-native-fbsdk-next/;
    const holders = sources('apps/mobile/src').filter(
      (file) => !file.includes('/__tests__/') && SDK.test(read(file)),
    );
    expect(holders).toEqual(['apps/mobile/src/lib/adTools.ts']);
    const module = read('apps/mobile/src/lib/adTools.ts');
    for (const file of sources('apps/mobile/src')) {
      expect(read(file), file).not.toMatch(/react-native-clarity|zlda7pfgyc|recordingNotice/);
    }
    expect(module.match(/\.logEvent\(/g)).toHaveLength(1);
    expect(module).toContain('logEvent(module.AppEventsLogger.AppEvents.CompletedRegistration)');
    expect(module).not.toMatch(/setUserData|setUserID|logPurchase|setCustomUserId|setCustomTag/);
    const policy = read('src/content/information/privacy.md');
    expect(policy).toContain('**Microsoft Clarity (no longer used in the app).**');
    expect(policy).toContain('**Facebook SDK (since version 0.2.2).**');
    expect(policy).toContain('never your email address or the alert choices you made');
  });

  // Owner decision 2026-12-30: Google's crash reports in the apps from 0.2.7,
  // behind the same switch, with no user ID and nothing a person typed.
  it('sends crash reports only from crashReports.ts, off until the switch is read, without text', () => {
    const settings = (
      JSON.parse(read('apps/mobile/firebase.json')) as { 'react-native': Record<string, boolean> }
    )['react-native'];
    expect(settings).toMatchObject({
      crashlytics_auto_collection_enabled: false,
      crashlytics_debug_enabled: false,
      // JavaScript errors go to our own service, without their message.
      crashlytics_is_error_generation_on_js_crash_enabled: false,
      crashlytics_javascript_exception_handler_chaining_enabled: true,
    });
    const code = sources('apps/mobile/src').filter((file) => !file.includes('/__tests__/'));
    // The package's own JavaScript sends error messages, so nothing may load it.
    for (const file of code) expect(read(file), file).not.toMatch(/react-native-firebase\/crashlytics/);
    expect(code.filter((file) => read(file).includes('NativeRNFBTurboCrashlytics'))).toEqual([
      'apps/mobile/src/lib/crashReports.ts',
    ]);
    const module = read('apps/mobile/src/lib/crashReports.ts');
    expect(module).not.toMatch(/setUserId|setAttribute|recordError|\.log\(|sendUnsentReports/);
    expect(read('apps/mobile/src/lib/usageStats.ts')).toMatch(
      /enabled = on;\s*await syncCrashReports\(on\);/,
    );
    expect(read('apps/mobile/src/lib/errorReports.ts')).toContain('previous(withoutMessage(error), isFatal)');
    const policy = read('src/content/information/privacy.md');
    expect(policy).toContain('**Crash reports (since version 0.2.7).**');
    expect(policy).toContain('never what you typed or pasted');
    const switchText = read('apps/mobile/src/components/SettingsViews.tsx').replace(/\s+/g, ' ');
    expect(switchText).toContain('Google also receives a report when the app crashes');
  });

  // A native crash file (minidump) and a heap dump are copies of the app's
  // memory, where a pasted prompt could be.
  it('keeps the two kinds of Android crash report that copy memory out of the app', () => {
    const { plugins } = (JSON.parse(read('apps/mobile/app.json')) as { expo: { plugins: unknown[] } }).expo;
    expect(plugins).toContain('./plugins/with-crash-report-limits');
    const { limitCrashReports } = createRequire(import.meta.url)(
      '../../apps/mobile/plugins/with-crash-report-limits.js',
    ) as { limitCrashReports: (gradle: string) => string };
    const once = limitCrashReports('buildscript {}\n');
    expect(once).toContain("module: 'firebase-crashlytics-ndk'");
    expect(once).toContain("force 'com.google.firebase:firebase-crashlytics:20.0.6'");
    expect(limitCrashReports(once)).toBe(once);
  });

  it('stops crash reports the moment usage statistics are switched off', () => {
    const { stopAtOnceOnAndroid, stopAtOnceOnIphone } = createRequire(import.meta.url)(
      '../../apps/mobile/plugins/with-crash-report-limits.js',
    ) as Record<'stopAtOnceOnAndroid' | 'stopAtOnceOnIphone', (native: string) => string>;
    const kotlin = stopAtOnceOnAndroid(
      'class A {\n\n  override fun onCreate() {\n    super.onCreate()\n  }\n}\n',
    );
    expect(kotlin).toMatch(/super\.onCreate\(\)\n {4}getSharedPreferences\("io\.invertase\.firebase"/);
    expect(kotlin).toContain('getInstance().setCrashlyticsCollectionEnabled(false)');
    const swift = stopAtOnceOnIphone(
      '    let delegate = ReactNativeDelegate()\n    return super.application(application, didFinishLaunchingWithOptions: launchOptions)\n',
    );
    expect(swift).toContain('reporter.setValue(false, forKey: "crashlyticsCollectionEnabled")');
    // What Google's code still had waiting to send goes before that code starts.
    expect(kotlin).toMatch(
      /attachBaseContext\(base\)\n {4}if \(!.+\) \{\n {6}deleteDatabase\("com\.google\.android\.datatransport\.events"\)/,
    );
    expect(swift).toMatch(
      /moveItem\(at: caches\.appendingPathComponent\("google-sdks-events"\), to: aside\)/,
    );
    expect(swift.indexOf('google-sdks-events')).toBeLessThan(swift.indexOf('let delegate'));
    for (const [change, once] of [
      [stopAtOnceOnAndroid, kotlin],
      [stopAtOnceOnIphone, swift],
    ] as const) {
      expect(change(once)).toBe(once);
      expect(() => change('something else')).toThrow('Expected one');
    }
  });

  it('names every screen and event the apps report on the privacy page', () => {
    const policy = read('src/content/information/privacy.md');
    const module = read('apps/mobile/src/lib/usageStats.ts');
    const screens = /USAGE_SCREENS = \[([^\]]+)\]/.exec(module)?.[1]?.match(/'([a-z_]+)'/g) ?? [];
    expect(screens.map((name) => name.replaceAll("'", ''))).toEqual([
      'home',
      'estimate',
      'compare',
      'data',
      'learn',
      'receipt',
      'images',
      'video',
    ]);
    expect(policy).toContain('Home, Estimate, Compare, Prices, Learn, PromptSpend It, Images, or Video');
    const events = [...module.matchAll(/\| \{ name: '([a-z_]+)'/g)].map((match) => match[1]);
    expect(events).toEqual([
      'share',
      'tutorial_complete',
      'alert_signup_sent',
      'link_open',
      'opened_from_link',
      'estimate_changed',
      'input_mode',
      'scenario_saved',
      'scenario_reopened',
      'savings_applied',
      'prices_unavailable',
    ]);
    for (const wording of [
      'that you opened a share sheet',
      'finished the guided tour',
      'sent an alert sign-up',
      "opened one of the app's links",
      'opened the app from a promptspend.com link',
      'changed an estimate (once each time the app opens)',
      'switched between typing a token count and pasting text',
      'saved or reopened a scenario',
      'applied a savings idea',
      'prices could not be loaded',
      'Share usage statistics',
      "sends your device's advertising identifier",
    ])
      expect(policy).toContain(wording);
  });

  it('is not on the bot-check page the apps open inside their own web view', () => {
    expect(read('public/mobile-turnstile.html')).not.toMatch(GOOGLE_TAG);
  });

  it('is started only by the three website entry points, so the extension and MCP server, which share src/, never pull it in', () => {
    const importers = sources('src').filter(
      (file) =>
        !/\.test\.tsx?$/.test(file) &&
        !file.startsWith('src/lib/analytics/') &&
        /from '[^']*analytics\/(notice|ga)'/.test(read(file)),
    );
    expect(importers.sort()).toEqual(['src/chrome/site-header.tsx', 'src/main.tsx', 'src/receipt/main.tsx']);
  });

  it('sends key events through a module that cannot load Google Analytics itself', () => {
    const events = read('src/lib/analytics/events.ts');
    expect(events).not.toMatch(/createElement|googletagmanager|from '\.\/(ga|notice)'/);
  });

  it('keeps the Measurement ID in one place', () => {
    const holders = [
      ...sources('src'),
      ...sources('scripts'),
      'vite.config.ts',
      'index.html',
      'receipt/index.html',
    ]
      .filter((file) => !/\.test\.tsx?$/.test(file))
      .filter((file) => read(file).includes(GA_MEASUREMENT_ID));
    expect(holders).toEqual(['src/lib/analytics/config.ts']);
  });
});

describe('the privacy page describes the analytics switch as it is set', () => {
  const policy = read('src/content/information/privacy.md');

  // Each position of the switch has sentences only it makes true. Flipping the
  // switch fails this test until the privacy page is rewritten to match.
  // No notice in this mode since 2026-10-30, every region, Europe included, is
  // treated the same, and since 2026-11-29 (owner decision) there is no off
  // switch and Global Privacy Control is not honored.
  const NOTICE_MODE = [
    'Google Analytics loads when a page opens; there is no pop-up, and the website has no setting to turn it off',
    'Google Analytics works the same way wherever you are, including in the European Economic Area',
    'There is no off switch on the website',
    'The website does not treat Global Privacy Control as an opt-out',
  ];
  const CONSENT_MODE = ['Google Analytics loads only after you click Accept', 'choose Decline on the notice'];

  // `GOOGLE_ANALYTICS_ENABLED` has two positions and each has sentences only it
  // makes true: running (the next two tests) or paused (the test after them).
  it.runIf(GOOGLE_ANALYTICS_ENABLED)(
    'says when Google Analytics loads, and how to refuse it, for the way the switch is set',
    () => {
      const [required, forbidden] = ANALYTICS_REQUIRES_CONSENT
        ? [CONSENT_MODE, NOTICE_MODE]
        : [NOTICE_MODE, CONSENT_MODE];
      for (const sentence of required) expect(policy).toContain(sentence);
      for (const sentence of forbidden) expect(policy).not.toContain(sentence);
      // The notice's old buttons are gone in both modes.
      expect(policy).not.toContain('OK or Turn off');
      expect(policy).not.toContain('Turn off on the notice');
    },
  );

  it.runIf(GOOGLE_ANALYTICS_ENABLED)(
    'names the cookies, what Google receives, and how to turn it off',
    () => {
      expect(policy).toContain('`_ga` and `_ga_' + GA_MEASUREMENT_ID.replace(/^G-/, '') + '`');
      expect(policy).toContain('except the private key a price-alert link carries');
      expect(policy).toContain('Google never receives text you paste');
      expect(policy).toContain('Google signals and ad personalization are switched on');
      expect(policy).toContain('tools.google.com/dlpage/gaoptout');
    },
  );

  // The off switch and the Global Privacy Control opt-out were removed on
  // 2026-11-29 (owner decision). Nothing public may still offer them.
  it('offers no off switch and no Global Privacy Control opt-out anywhere', () => {
    expect(policy).not.toContain('[[analytics-choice]]');
    expect(policy).not.toMatch(/use the control below|with the control above|treats as that opt-out/);
    expect(policy).not.toContain(
      'If your browser sends Global Privacy Control, Google Analytics does not load',
    );
    expect(policy).toContain('a choice you made with it before that date is no longer followed');
    for (const file of ['src/components/SiteFooter.tsx', 'src/lib/seo/render.ts']) {
      expect(read(file), file).not.toMatch(/Your privacy choices|#analytics-choice/);
    }
    for (const file of [
      'README.md',
      'SECURITY.md',
      'docs/ARCHITECTURE.md',
      'src/content/information/support.md',
    ]) {
      expect(read(file), file).not.toMatch(
        /Your privacy choices|turn it off on the privacy|treats? (it|that) as (an|the|that) opt-out/i,
      );
    }
  });

  it.skipIf(GOOGLE_ANALYTICS_ENABLED)(
    'says the website does not use Google Analytics, and describes nothing that is not running',
    () => {
      expect(policy).toContain('does not currently use Google Analytics');
      for (const sentence of [...NOTICE_MODE, ...CONSENT_MODE]) expect(policy).not.toContain(sentence);
      expect(policy).not.toContain('`_ga_' + GA_MEASUREMENT_ID.replace(/^G-/, '') + '`');
      expect(policy).not.toContain('tools.google.com/dlpage/gaoptout');
      // The README and SECURITY.md describe the same state.
      expect(read('README.md')).toContain('Google Analytics is paused');
      expect(read('SECURITY.md')).toContain('is paused');
    },
  );

  // The other half of the pause test above: when the switch goes back to true, the
  // documents that say "paused" must be rewritten, not left behind.
  it.runIf(GOOGLE_ANALYTICS_ENABLED)('no longer says Google Analytics is paused anywhere', () => {
    for (const file of ['README.md', 'SECURITY.md', 'docs/ARCHITECTURE.md', 'docs/PAGES.md']) {
      expect(read(file), file).not.toMatch(/Google Analytics (4 )?is paused/i);
    }
  });

  it('no longer promises what the website stopped doing', () => {
    for (const file of [
      'README.md',
      'SECURITY.md',
      'src/components/SiteFooter.tsx',
      'src/components/Provenance.tsx',
      'src/lib/seo/render.ts',
      'tools/make-assets.py',
      'index.html',
    ]) {
      expect(read(file), file).not.toMatch(/no cookies|there is no cookie|accounts, ads or cookies/i);
    }
    expect(read('tools/make-promo.py')).not.toContain('"NO COOKIES"');
  });
});

describe('Ahrefs Web Analytics', () => {
  // The page policies admit analytics.ahrefs.com (scripts/check-csp.ts); the
  // privacy page must say so, and say no off switch covers it.
  it('is described on the privacy page', () => {
    const policy = read('src/content/information/privacy.md');
    expect(policy).toContain('counts visits in six ways');
    expect(policy).toContain('analytics.ahrefs.com');
    expect(policy).toContain(
      'Like Google Analytics, it has no off switch and loads whether or not your browser sends Global Privacy Control.',
    );
  });
});

describe('Meta Pixel and LinkedIn Insight Tag', () => {
  // The page policies admit Meta's and LinkedIn's hosts (scripts/check-csp.ts),
  // so the privacy page must say what they send, the cookies, and that the
  // purpose is ad targeting.
  const policy = read('src/content/information/privacy.md');

  it('are described on the privacy page, with their cookies and purpose', () => {
    expect(policy).toContain('counts visits in six ways');
    expect(policy).toContain('**Meta Pixel and LinkedIn Insight Tag.**');
    expect(policy).toContain('connect.facebook.net');
    expect(policy).toContain('snap.licdn.com');
    expect(policy).toContain('so we can show them ads on Facebook, Instagram and LinkedIn (retargeting)');
    for (const cookie of ['_fbp', '_fbc', 'li_fat_id', 'li_sugr', 'bcookie', 'lidc', 'UserMatchHistory']) {
      expect(policy).toContain('`' + cookie + '`');
    }
    expect(policy).toContain('no "advanced matching" is set up');
    expect(policy).toContain('a LinkedIn conversion named "PromptSpend price alert sign-up"');
    expect(policy).toContain('never your email address or the alert choices you made');
  });

  it('are described in the README and the security policy', () => {
    expect(read('README.md')).toContain('Meta Pixel');
    expect(read('SECURITY.md')).toContain('LinkedIn Insight Tag');
  });
});

describe('Microsoft Clarity', () => {
  // The page policies admit *.clarity.ms and c.bing.com (scripts/check-csp.ts),
  // so the privacy page must describe the recordings honestly: what they
  // capture, the cookies, that every text box is masked, and that it ignores
  // Global Privacy Control.
  const policy = read('src/content/information/privacy.md');

  it('is described on the privacy page, cookies and masking included', () => {
    expect(policy).toContain('**Microsoft Clarity.**');
    expect(policy).toContain('www.clarity.ms');
    expect(policy).toContain('enough to play the visit back like a video');
    for (const cookie of ['_clck', '_clsk', 'CLID', 'MUID', 'ANONCHK', 'MR', 'SM', 'SRM_B']) {
      expect(policy).toContain('`' + cookie + '`');
    }
    expect(policy).toContain('Every text box is masked');
    expect(policy).toContain('Microsoft Clarity records it only as masked');
    expect(policy).toContain('Microsoft keeps recordings for 30 days');
  });

  it('masks the boxes the privacy page names', () => {
    expect(read('src/components/EstimateView.tsx')).toContain('data-clarity-mask="true"');
    expect(read('src/components/LearnView.tsx')).toContain('data-clarity-mask="true"');
    expect(read('src/receipt/ShareReceiptBuilder.tsx')).toContain('data-clarity-mask="true"');
    expect(read('src/lib/seo/render.ts')).toContain('id="tc-text" class="tc-text" data-clarity-mask="true"');
    const bill = read('src/chrome/bill-frame.ts');
    for (const id of ['bc-text', 'bc-billed', 'bc-result'])
      expect(bill).toMatch(new RegExp(`id="${id}"[^>]*data-clarity-mask="true"`));
  });

  it('is described in the README and the security policy', () => {
    expect(read('README.md')).toContain('Microsoft Clarity');
    expect(read('SECURITY.md')).toContain('Microsoft Clarity');
  });
});

describe('what SECURITY.md says about the site itself', () => {
  const security = read('SECURITY.md').replace(/\s+/g, ' ');

  it('does not say the policy keeps text away from the measurement services it allows', () => {
    // `connect-src` lists them, so only the code can keep pasted text from them.
    expect(security).not.toContain('opens `connect-src` only for the alerts API');
    expect(security).toContain('is the code and its tests, not the policy');
  });

  it('says who sets the headers a static host cannot', () => {
    expect(security).toContain('Cloudflare, in front of it, adds the ones a `<meta>` tag cannot carry');
  });
});
