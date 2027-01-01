# PromptSpend Mobile

Native iOS and Android applications for PromptSpend, built with Expo SDK 58, React Native, TypeScript, and Expo Router.

Status: native parity beta. The app loads validated live pricing, dates any price more than a day old, and executes the same extracted cost engine as the website. Estimate, four-model workload comparison, every price, Learn, Settings, private on-device pasted-text estimation, Search, Guided Tour, CSV/scenario sharing, and persisted appearance choices are implemented in source. Store release remains blocked on the physical-device and accessibility gates in [`../../docs/MOBILE_PARITY.md`](../../docs/MOBILE_PARITY.md).

The full public Launch Release was approved on 2026-08-12. Its Home Cost Brief, five-destination navigation, onboarding, presets, saved scenarios, favorites/watchlist, Savings Playbook, Cost Sensitivity Lab, Estimate Receipt, PromptSpend Receipt, Privacy Shield, resilience, accessibility, visual polish, and release gates are defined in [`../../docs/MOBILE_LAUNCH_RELEASE.md`](../../docs/MOBILE_LAUNCH_RELEASE.md) and [`../../docs/MOBILE_PARITY_2026_09.md`](../../docs/MOBILE_PARITY_2026_09.md).

The icon, Android adaptive/monochrome layers, splash artwork, and favicon use the established PromptSpend mark from the production website. Space Grotesk, IBM Plex Sans, and JetBrains Mono are bundled locally with their licenses; the app never downloads interface fonts at runtime.

## Cloud identity

- Expo owner: `crestwood-holdings`
- Expo slug: `promptspend-app`
- EAS project ID: `9671ef3e-be90-49ba-aebe-56b6982af806`
- iOS bundle identifier: `com.promptspend.app`
- Android application ID: `com.promptspend.app`
- Deep-link scheme: `promptspend`

Apple has accepted and processed production builds under this identifier. Google Play registration is paid. The owner is working with Google to transition the developer account from personal to organization; until Play Console confirms that change and its production path, personal-account testing requirements remain a release contingency. Android physical-device, beta, policy, and release-quality gates remain required regardless of account type.

## Local commands

Run commands from `apps/mobile`:

```sh
npm install
npm run lint
npm run typecheck
npx expo-doctor
npm run start
```

Platform development:

```sh
npm run ios
npm run android
npm run web
```

Cloud-project verification:

```sh
npx eas-cli@28.5.0 whoami
npx eas-cli@28.5.0 project:info
```

Never store an Expo password, access token, recovery code, Apple signing credential, Google service-account key, or store secret in this directory. Interactive account access belongs in the provider's secure login flow. CI credentials will be added only when a specific workflow requires them.

## Privacy and data boundaries

- Pasted prompt text must stay on the device.
- Prompt text must never enter logs, crash metadata, alerts, analytics, or shared links.
- Prices must pass schema validation before display, with sync freshness evidence shown in the interface.
- Each cold start shows the prices saved on the device and attempts a live catalog refresh. A failed refresh keeps the last validated download, whatever its age (owner decision 2026-12-30; until then the app hid every price after 24 hours). From 24 hours old, “Prices last checked <date>. Connect to update.” stays above every page and sheet that shows a price or a bill (`src/components/OldPrices.tsx`), and shared cards, comparison texts and spreadsheets carry the date. With no download at all the app shows no price.
- Token counts are called exact only after tokenizer parity is proven on the target runtime.
- Usage statistics go to Google Analytics through Firebase, from `src/lib/usageStats.ts` only: screen names and a fixed list of events (share opened, tour finished, alert sign-up sent, link opened, opened from a link), with every value taken from a closed list. Since 0.2.1 (owner decision 2026-11-29) the advertising identifier is collected and Google's ad signals are granted: `firebase.json` starts each launch with ad consent denied, and `usageStats.ts` grants it on Android and, on iPhone, only after the person taps Allow on Apple's App Tracking Transparency prompt, asked once after onboarding (SSAID, IDFV and ad-network registration stay off); nothing starts until the saved choice is read, and **Share usage statistics** in Settings switches it off and clears the on-device data. It ships only in a store build, because it adds native code. Since 0.2.2 Meta's Facebook SDK (installs, opens and the alert sign-up as a conversion; on iPhone only after Allow) follows the same switch, from `src/lib/adTools.ts` only. Microsoft Clarity was removed on 2026-12-26 (owner decision).
- From 0.2.7 (owner decision 2026-12-30) crashes of the native side go to Google through Firebase Crashlytics, from `src/lib/crashReports.ts` only, behind the same switch. `firebase.json` starts it off; the library remembers the switch and acts on it from the next launch. The package's own JavaScript is never loaded, because it sends error messages, which can quote typed text; for the same reason `src/lib/errorReports.ts` strips the message from an error that closes the app. `plugins/with-crash-report-limits.js` holds Android's library at 20.0.6 and leaves out its native-crash part, because the newer or fuller versions can send a copy of the app's memory. Check both again before raising the Firebase version.
- No advertisements, purchases, subscriptions, or user accounts are planned for version 1.

See [`../../docs/MOBILE.md`](../../docs/MOBILE.md) and [`../../design-system/promptspend-mobile/MASTER.md`](../../design-system/promptspend-mobile/MASTER.md) for the project gates and visual source of truth.

## Current architecture

- `../../packages/core` owns platform-neutral catalog validation, freshness, exact integer cost math, and display formatting.
- The existing `src/lib` paths are compatibility exports, so the website, API, and tests keep their stable imports.
- `src/data/catalog.ts` owns the native network and file-cache adapter. It never persists prompts or scenario inputs.
- Estimate lets people either enter known token counts or paste the real system prompt, typical user message, and representative model response. Its model picker combines search with an accessible multi-country filter derived from the live catalog. Pasted text remains only in screen state; the app derives an immediate, clearly marked approximate token count with the selected model's catalog profile.
- Compare applies the same text and usage assumptions to as many as four models, derives each model's workload independently from its own tokenizer profile, starts with the website's representative frontier-to-budget shortlist, ranks costs cheapest-first, shows monthly deltas and potential annual savings, and rejects a fifth model without changing the current selection. Its picker uses the same combined search and country controls without clearing hidden selections.
- Prices holds the complete searchable/sortable catalog, country and legacy/unlisted filters, provenance details and links, and an accessible illustrative capability-versus-price map tied to the four-model shortlist. One country selection narrows and rescales both the map and catalog list; the control repeats beside the long list so it remains reachable.
- Learn reads the same seven lesson modules as the website and includes a private three-family token lab. Counts remain honestly labeled as calibrated estimates pending Hermes parity proof.
- Settings shows price-check health, public sync evidence, the trust ladder, flagged prices, commit-feed and repository options, privacy and support resources, and API/MCP/editor integrations. Its native Alert Center handles double opt-in, cadence, country-filtered full-catalog model selection, passwordless preference management, and destructive unsubscribe without sending users to the website. Only Turnstile runs in an isolated WebView that receives no email address, model choices, scenario data, or prompt text. Native push remains withheld until the alerts Worker supports APNs/FCM tokens; browser VAPID subscriptions cannot be reused by native apps.
- Search covers every destination, models, comparison selection, appearance, the tour, and scenario reset. The seven-step contextual tour navigates to and spotlights Home, Estimate, Compare, PromptSpend It, Prices, Learn, and the global tools. Appearance persists System/Light/Dark, four accents, and cool/warm canvases on-device.
- Scenario links carry only model choices, derived token counts, and assumptions. Native CSV export includes costs, warnings, assumptions, provenance, and freshness evidence.
- Estimate and comparison results open the native system share sheet. Platform-neutral text builders in `../../packages/core` exclude prompt content and keep explicit field separators when email clients collapse plain-text line breaks.
- Exact native tokenization remains gated on golden-fixture, performance, and memory proof under Hermes on physical iOS and Android devices; until then, pasted-text counts use the documented calibrated estimate.
- CI typechecks and lints the native source, validates Expo configuration, and creates production bundles for iOS, Android, and web.
- The responsive layout supports iPhone, iPad, Android phone/tablet, light/dark appearance, safe areas, and landscape. Native screen-reader and largest-text testing still requires physical devices.
