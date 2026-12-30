# PromptSpend Mobile Beta and QA

Also complete the September Receipt, promotional-rate, provenance, and report-link
checks in [`MOBILE_PARITY_2026_09.md`](MOBILE_PARITY_2026_09.md) against the exact
replacement binary. Earlier device results do not certify these additions.

Status: active test protocol

Last reviewed: 2026-12-29

## What to test, and where to write it down

- The builds in the stores and what each was made from are in
  `apps/mobile/store/build-history.json`. As of this review that is version
  0.2.6: iOS build 35 and Android versionCode 30.
- Every store build gets its own record, copied from
  `docs/qa/RELEASE_TEMPLATE.md` to `docs/qa/RELEASE_<version>.md`. Name the
  exact installed build in it. `docs/qa/RELEASE_0.2.6.md` is the current one.
- The seven smoke flows in `apps/mobile/maestro` run on an Android emulator
  (GitHub Actions, _Mobile smoke_) and on a connected phone. VoiceOver,
  TalkBack, share targets, real notifications of an update and everything on an
  iPad stay hand tests.
- The records of the private 0.1.0 builds (August and September 2026) are kept
  in `docs/qa/` as history. They say nothing about a current build.

A cloud build that finishes, and a test that passes on source code, are not a
device result.

## Device matrix

Required before public submission:

- Current supported iPhone: portrait and landscape.
- Smaller/older supported iPhone if available: portrait and largest text.
- iPad: portrait and landscape, hardware keyboard where available.
- Purchased Samsung Galaxy A15 5G: portrait and landscape.
- At least one additional Android size/API through Play pre-launch testing or a
  reputable remote-device service; this supplements but does not replace the
  physical Android phone.

For every device record model, OS version, free storage, locale, text/display
size, light/dark setting, and assistive technology.

## P0 journeys

1. Clean install, launch, complete and skip onboarding, relaunch.
2. Load current pricing; verify freshness, source date, and degraded messaging.
3. Estimate with known token counts.
4. Estimate by pasting system, user, and response text separately; confirm each
   private-text notice and derived count.
5. Compare one, two, and four models; reject a fifth without losing state.
6. Filter the Estimate picker, Compare picker, Compare catalog/Value Map, and
   Price alerts model picker (Settings) by one and multiple countries. Combine country
   filters with search, restore All, and confirm hidden selections remain saved.
7. Exercise caching, reasoning, batch, scale, turns, conversation growth, and
   long-context warnings against known engine fixtures.
8. Save, rename, duplicate, restore, delete, and undo a scenario.
9. Share estimate, comparison, scenario link, CSV, receipt image, and receipt
   text to at least Messages, Mail/Gmail, Files/Drive, and one third-party target.
10. Search for a model and command; complete Guided Tour and confirm every step
    navigates, scrolls, spotlights, and announces the surface it describes; test
    Back, Exit, Finish, Reduce Motion, and replay; change appearance.
11. Read every Learn lesson and use the private token lab.
12. In Settings, Price alerts, complete email subscribe and double opt-in; request and
    verify a management code; update cadence/scope/models; exercise an invalid
    and expired code; unsubscribe and confirm deletion. Then open every source,
    support, privacy, API, MCP, VS Code, and Open VSX link and cancel each
    browser/share handoff safely.

## Resilience cases

- First launch with working network.
- Network lost after a successful refresh with cache age under 24 hours.
- Cache exactly 24 hours old and older than 24 hours.
- Leave the app foregrounded while its prices turn 24 hours old; the line
  “Prices last checked <date>. Connect to update.” must appear without
  navigation or a manual refresh, on every price screen, and go once updated.
- Type a numeric change and tap Apply, Save, Share, CSV, or Receipt without
  first dismissing the keyboard; the action must use the visible accepted input
  or explain why the draft cannot be used.
- Simulate full/read-only storage and corrupt saved state; no action may report
  a durable save, rename, or deletion that the device did not acknowledge.
- Device clock behind the cache timestamp.
- Corrupt or partially written cache file.
- Pricing returns HTTP error, timeout, malformed JSON, invalid schema, and a
  valid catalog with missing health evidence.
- Slow network, background/foreground during fetch, interrupted share, denied
  browser handoff, full/read-only storage, low-memory relaunch, and airplane
  mode recovery.

Automated catalog tests cover the decision rules. Physical QA must confirm the
user sees a stable, actionable error rather than a blank or stale estimate.

## Privacy sentinel

Use a unique, harmless sentinel phrase in every pasted field. After the full
journey, verify it is absent from:

- saved scenario storage and catalog cache;
- shared text, scenario URL, CSV, receipt image metadata, and temporary filename;
- console output, native logs, alerts, error messages, crash metadata, and
  network request URL/body/header capture;
- app relaunch, Search, recent items, keyboard-visible UI, and OS backups where
  inspectable.

A single sentinel leak is a release blocker.

## Accessibility and presentation

Run the complete `MOBILE_ACCESSIBILITY.md` script. In addition:

- no primary control below 44 points on iOS or 48 dp on Android;
- no horizontal clipping at largest practical text/display size;
- all five tab labels remain readable without truncation;
- keyboard focus remains visible and modal focus returns to its opener;
- values are spoken with labels and not as unexplained punctuation;
- selected, warning, savings, freshness, and error states remain clear in
  grayscale and without relying on accent color;
- ticker pauses, touch navigation remains available, and Reduce Motion stops
  automatic changes;
- screenshots and share previews remain readable in light and dark modes.

## Defect template

**Title:** `[Platform][Build][Severity] concise failed outcome`

- Build/version:
- Device and OS:
- Orientation, appearance, accent/canvas, text/display size:
- Assistive technology:
- Network state:
- Preconditions:
- Steps:
- Expected:
- Actual:
- Reproduction rate:
- Screenshot/video/log with private data removed:
- Privacy or cost-correctness impact:
- Workaround:

Severity:

- P0: privacy leak, wrong cost without warning, data loss, security issue, or
  primary journey impossible. Release blocked.
- P1: repeatable major failure with no reasonable workaround. Release blocked.
- P2: material defect with a safe workaround. Owner decides after documented
  risk review.
- P3: cosmetic or low-impact improvement. May be scheduled after launch.

## Exit criteria

- All P0 journeys pass on every required physical device.
- Zero open P0 or P1 defects; every accepted P2 has explicit owner approval.
- Cost parity and privacy sentinel suites pass 100%.
- No crash, hang, clipped primary action, or inaccessible modal in the matrix.
- Store screenshots are captured from the approved release candidate.
- App Privacy, Data Safety, content ratings, and accessibility claims are
  reconciled to the exact binary and evidence.
