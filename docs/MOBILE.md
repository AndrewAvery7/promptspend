# PromptSpend mobile applications

Status: launch-scope native source implemented; hardened release-candidate device QA pending

PromptSpend will ship native iOS and Android applications from one React Native and Expo codebase. The mobile work must preserve the existing website, public API, MCP server, VS Code extension, catalog pipeline, and privacy guarantees.

This public document deliberately excludes legal entity details, D-U-N-S information, account identifiers, device serial numbers, credentials, and recovery information. Those records belong in the private project checklist outside this repository.

## Stable application identity

These values are the permanent source identifiers. Publisher-account acceptance
and public-release authority are tracked separately from this repository.

| Purpose                | Value                                           |
| ---------------------- | ----------------------------------------------- |
| Store display name     | `PromptSpend`                                   |
| Expo owner             | `crestwood-holdings`                            |
| Expo project slug      | `promptspend-app`                               |
| EAS project ID         | `9671ef3e-be90-49ba-aebe-56b6982af806`          |
| iOS bundle identifier  | `com.promptspend.app`                           |
| Android application ID | `com.promptspend.app`                           |
| Native URL scheme      | `promptspend`                                   |
| Marketing URL          | `https://promptspend.com/`                      |
| Support URL            | `https://promptspend.com/support/`              |
| Privacy URL            | `https://promptspend.com/privacy/`              |
| Pricing catalog        | `https://promptspend.com/data/v2/pricing.json`  |
| Sync status            | `https://promptspend.com/data/sync-status.json` |

The Expo owner, slug, and EAS project ID are linked. Changing the bundle or
application ID after a public release would create a different application.

The support and privacy pages are implemented in the static-site build and
included in its sitemap, CSP, canonical, and link-integrity checks. They are not
considered live until the website deployment containing them is verified.

## Historical repository starting state

- Mobile work began from synchronized `main` commit `1fafd36`.
- The initial working branch was `mobile/phase-0-foundation`.
- The initial safety branch was `safety/pre-mobile-sync-20260810`.
- A named safety stash preserves the two pre-existing local worktree files. It must not be popped as part of mobile development because those files are already restored in the worktree.
- Mobile commits must stage only explicitly reviewed mobile paths.

## Version 1 product decisions

- Free download.
- No ads shown in the app.
- No purchases or subscriptions.
- No PromptSpend password/account profile. Optional email price alerts use
  double opt-in and short-lived management codes.
- Phone-first layouts for the initial release.
- A deliberate tablet experience follows the phone release.
- Since 0.2.1 (owner decision 2026-11-29) usage statistics (screen names and a fixed list of actions) go to Google Analytics through Firebase with the advertising identifier and Google's ad signals; on iPhone only after the person allows tracking. Since 0.2.2 Meta's Facebook SDK (on iPhone only after Allow) is added; Microsoft Clarity was removed on 2026-12-26. From 0.2.7 (owner decision 2026-12-30) crash reports go to Google through Firebase Crashlytics. They can all be switched off in the app; see `apps/mobile/README.md`.
- Optional native price alerts are the only planned server-backed personal configuration.

## Non-negotiable safety boundaries

1. Pasted prompt text stays on the device and is never included in telemetry, alerts, logs, crash metadata, or shared links.
2. Prices are displayed only after schema validation and freshness checks.
3. A network failure may use the last validated catalog. Once it is 24 hours old, every screen that shows a price or a bill must say when prices were last checked, in a line that cannot be dismissed or scrolled away (owner decision 2026-12-30).
4. No client secret, store credential, signing key, recovery code, D-U-N-S record, or private account detail is committed to Git.
5. Token counts are labeled exact only after the tokenizer is proven against shared golden fixtures on the target runtime.
6. Store privacy declarations must describe actual behavior, including optional push tokens and alert preferences.

## Phase gates

### Phase 0 exit

- Organization publisher model confirmed.
- Version 1 business model confirmed.
- Permanent application identifiers accepted in the appropriate consoles.
- Expo, Apple Developer, and Google Play organization access established with two-factor authentication and recovery ownership documented privately.
- At least one iPhone is available; Android acquisition is tracked before closed beta.
- Existing repository work is preserved.

### Phase 1 exit

- Signed development builds run on physical iOS and Android devices.
- Catalog validation and the warning on prices over 24 hours old are proven.
- The shared cost engine matches website golden fixtures.
- `js-tiktoken/lite` is either proven under Metro/Hermes or rejected with an explicitly labeled fallback.
- Startup, catalog parsing, tokenization time, and representative memory use are recorded.

### Dependency security checkpoint

The SDK 58 app's current npm audit findings and risk controls are documented in `apps/mobile/SECURITY.md`. Expo Doctor and Expo's version compatibility check must remain green, but those checks do not replace advisory review. Forced audit downgrades are prohibited; findings must be traced to reachable runtime or build-tool behavior and reviewed again before beta and release.

### Current source evidence (2026-08-16)

- Expo SDK 57 application created at `apps/mobile`; upgraded to Expo SDK 58 (React Native 0.88) on 2026-10-29 as app version 0.2.0.
- EAS project linked to `@crestwood-holdings/promptspend-app`.
- App name, owner, slug, project ID, native URL scheme, iOS bundle identifier, and Android application ID resolve through Expo's public configuration command.
- Generated tutorial code and unrelated tutorial assets removed.
- The first platform-neutral slice now lives in `packages/core`: pricing types and validation, freshness/catalog indexing, integer cost math, and display formatting.
- Stable website and API import paths remain as compatibility exports, and the full website regression suite remains green after extraction.
- The mobile catalog adapter fetches the live pricing and sync manifests on cold start, validates before use, and keeps a bounded native file cache.
- The app reads `/data/v2/`, a copy the website build makes of the four data files. When a file changes in a way released apps cannot read, publish the new shape under the next number and keep `v2` as it was. `npm run validate:catalog`, which the daily sync runs before it publishes, reads every file with the validator each released app was built with (`apps/mobile/store/validators/`) and stops when one refuses it.
- A model the app cannot read is left out and counted on screen; when more than one in ten is unreadable the file is refused.
- Prices saved on the device are shown at once while the new file downloads, and checked again when the app comes back to the front after an hour or more. A failed refresh keeps the last validated download. From 24 hours old it carries a fixed line with the day prices were last checked. Without any valid source the app displays a retry state and no calculated prices.
- No hard-coded fallback price table is shipped in the app binary.
- The native Estimate slice includes searchable model selection, manual token counts or private pasted-text estimation for all three workload fields, conversation-history compounding, traffic inputs, optional prompt-cache assumptions, monthly/daily/annual results, impossible-scenario warnings, and calculation disclosure.
- Native Compare supports up to four selected models and derives pasted-text token estimates separately for each model's catalog profile before ranking costs. Pasted text is held only in screen state and is excluded from shared results.
- The interface uses the existing light/dark cobalt design tokens, safe areas, Expo Router, semantic controls and 48dp interactions. From 900 points wide Estimate and Compare use two columns; narrower than that, one. iPad support is enabled in the application configuration.
- The complete launch navigation is implemented: Home, Estimate, Compare,
  Prices, and Learn, plus Settings, Search, Guided Tour, appearance controls,
  saved scenarios, decision artifacts, and native sharing.
- Optional native email-alert subscription and management are implemented. The
  email address, cadence, scope, and selected model identifiers leave the
  device only when the user chooses that feature; prompt text never does.
- Mobile lint, strict TypeScript checks, the release-contract preflight, and 86
  Jest tests across 20 suites pass.
- Expo dependency compatibility check passes.
- Expo Doctor passes all 21 checks.
- Local Expo export produces Android, iOS, and web bundles from the hardened
  source. This is bundle evidence, not an EAS build or store submission.
- Browser-level compatibility tests prove model selection, recalculation, cache-assumption disclosure, and hard withholding when no valid catalog is available.
- Earlier private iOS and Android binaries exist, but they predate the current
  hardening work and are baseline records only. A new private QA binary requires
  separate explicit approval.
- Remaining release proof requires physical iPhone, iPad, and Android execution
  of the hardened binary, real alert-email delivery, assistive-technology and
  largest-text passes, exact build provenance, tokenizer fixture comparison,
  and measured device performance.

## Planned repository layout

```text
apps/
  mobile/              Expo application and native adapters
packages/
  core/                Platform-neutral pricing, validation, and cost logic
src/                    Existing website
api/                    Existing public pricing API
mcp/                    Existing MCP server
vscode/                 Existing VS Code extension
worker/                 Existing alerts service
```

The website stays in its current location during the first extraction. Shared modules move in small, parity-tested slices rather than through a single large repository restructure.
