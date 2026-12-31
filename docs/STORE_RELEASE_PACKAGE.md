# PromptSpend Store Release Package

Status: both apps are live in the stores. The privacy answers below are the
**correct answers for the app as it is today** (version 0.2.7), checked against
the app's code and both stores' own rules on 2026-12-29. Where a live store form
says something else, the form is what needs correcting. Review every answer
against the privacy policy before any resubmission.

Last reviewed: 2026-12-29

## Sources of truth

- Localized store copy: `apps/mobile/store/metadata.en-US.json`
- Application identifiers and artwork: `apps/mobile/app.json`
- Build and submission profiles: `apps/mobile/eas.json`
- Privacy policy: `src/content/information/privacy.md`
- Support page: `src/content/information/support.md`
- Accessibility claim evidence: `docs/MOBILE_ACCESSIBILITY.md`
- Website-to-app capability audit: `docs/MOBILE_PARITY.md`

`npm run check:release` in `apps/mobile` enforces the current Apple and Google
text limits, artwork dimensions and alpha expectations, identifiers, URLs, and
presence of every release document.

## Product identity

| Field                 | Value                                  | Status                                                |
| --------------------- | -------------------------------------- | ----------------------------------------------------- |
| Name                  | PromptSpend                            | Ready                                                 |
| Version               | 0.2.7                                  | Ready; build numbers remain remotely auto-incremented |
| iOS bundle ID         | `com.promptspend.app`                  | Locked by uploaded builds                             |
| Android package       | `com.promptspend.app`                  | Locked before first Play release                      |
| App Store Connect app | `6800386428`                           | Active                                                |
| Expo project          | `9671ef3e-be90-49ba-aebe-56b6982af806` | Active                                                |
| Apple account type    | Organization migration processing      | Pending Apple completion                              |
| Google account type   | Organization                           | Verified live in Play Console on 2026-09-09           |
| Default language      | English (U.S.)                         | Proposed                                              |
| Price                 | Free, no in-app purchases              | Owner-approved release default                        |
| Apple categories      | Developer Tools; Business              | Proposed                                              |
| Google category       | Tools                                  | Proposed                                              |
| Copyright owner       | Crestwood Holdings Management LLC      | Owner-approved release default                        |

Play Console now identifies publisher `4914249645624372750` as an Organization
account. PromptSpend still uses an internal-track install and physical QA before
production; organization status removes only the contingency that treated the
account as a newly created personal publisher.

## Store copy

The exact App Store subtitle, promotional text, description, keywords, Google
short and full descriptions, URLs, support email, and first-release notes live
in `apps/mobile/store/metadata.en-US.json`. This avoids a release operator
copying an older paragraph from a planning document.

Copy principles:

- Lead with the problem solved: understanding the AI bill before production.
- State private on-device prompt handling precisely; never claim that ordinary
  public-catalog network requests do not occur.
- Describe up-to-four-model comparison, PromptSpend It, savings guidance,
  Learn, Settings, Search, the guided tour, saved estimates, and the widgets.
- Never imply that price establishes equivalent model quality or that estimates
  equal provider invoices.
- Do not use rankings, awards, unverifiable superlatives, testimonials,
  competitor trademarks as keywords, or temporary price claims.

## App Review notes

Use this as the draft review note, updating the build number and any changed
behavior before submission:

> PromptSpend requires no login, account, subscription, or purchase. On first
> launch, complete or skip the three-step tour. Estimate accepts known token
> counts or representative pasted text; pasted text is processed in app memory
> and is never sent to PromptSpend or saved. Compare supports up to four models.
> The app downloads public pricing and sync-status JSON from promptspend.com and
> keeps the last validated download when offline; from 24 hours old, a fixed
> line on every price screen gives the date it was last checked. Test
> sharing from an estimate or comparison; the preview contains derived counts,
> assumptions, and costs but never pasted text. In Settings > Price alerts, email alerts
> are optional: enter an address, complete the Cloudflare human-verification
> sheet, then confirm using the received email. Existing subscribers can request
> a six-digit code and manage cadence and followed models in the app. The code
> expires after 10 minutes and the management session after 30 minutes. No review
> account or credentials are required. The app sends usage statistics (screen
> names and a fixed list of actions, never typed or pasted text) to Google
> Analytics through Firebase; they can be switched off under Settings >
> Privacy > Share usage statistics. From version 0.2.1 the statistics
> include the advertising identifier: on iPhone the app shows Apple's App
> Tracking Transparency prompt once, about three seconds after the welcome
> screens are finished (on a fresh install: complete onboarding, then wait on
> Home), and only while Share usage statistics is on. It reads the IDFA and
> grants Google's ad consent only if the person taps Allow. Meta's
> Facebook SDK follows the same switch; on iPhone it sends Meta nothing until
> Allow. From version 0.2.7 crash reports go to Google through Firebase
> Crashlytics behind the same switch, without typed or pasted text.
> Native push notifications, accounts, ads, and in-app purchases are not
> present in this version.

No review credentials are required. Reviewer contact information belongs in
the private store portal and must not be committed to this public repository.

## Apple App Privacy answers

The whole label, as it should read. Apple lets the label be changed at any time
without an app update.

| Data type             | Purposes                                                                 | Linked to the user | Used for tracking |
| --------------------- | ------------------------------------------------------------------------ | ------------------ | ----------------- |
| Email Address         | App Functionality                                                        | Yes                | No                |
| Product Interaction   | Analytics; Third-Party Advertising; Developer's Advertising or Marketing | Yes                | Yes               |
| Device ID             | Analytics; Third-Party Advertising; Developer's Advertising or Marketing | Yes                | Yes               |
| Coarse Location       | Analytics; Third-Party Advertising; Developer's Advertising or Marketing | Yes                | Yes               |
| Crash Data            | Analytics; App Functionality (from 0.2.7)                                | Yes                | No                |
| Other Diagnostic Data | Analytics; App Functionality (from 0.2.7)                                | Yes                | No                |

On 2026-12-28 the public label showed Product Interaction, Device ID and Coarse
Location as not linked to the user. That is wrong: Apple counts data tied to a
device as linked, and these three carry the advertising identifier.

The reasons, type by type:

- Data type: Contact Info → Email Address.
  - Purpose: App Functionality.
  - Linked to the user: Yes. The address identifies the alert subscription.
  - Used for tracking: No.
  - Collection is optional; estimates, comparisons, Learn, and local saved
    scenarios require no email address or account.

From 0.2.1 (owner decision 2026-11-29: advertising identifier on):

- Data type: Usage Data → Product Interaction.
  - Purposes: Analytics; Third-Party Advertising; Developer's Advertising or
    Marketing (Apple's words for sharing data with companies that show our ads).
  - Linked to the user: **Yes** (Google signals is on, and the IDFA links it).
  - Used for tracking: **Yes**. With the IDFA and ad personalization granted,
    Google can combine it with data from other companies' apps and websites
    for advertising, which is Apple's definition of tracking.
- Data type: Identifiers → Device ID (the IDFA, after Allow, and Firebase's
  app-instance ID).
  - Purposes: Analytics; Third-Party Advertising; Developer's Advertising or
    Marketing (Apple's words for sharing data with companies that show our ads).
  - Linked to the user: Yes.
  - Used for tracking: **Yes**.
- Data type: Location → Coarse Location (Google derives it from the masked IP
  address).
  - Purposes: Analytics; Third-Party Advertising; Developer's Advertising or
    Marketing (Apple's words for sharing data with companies that show our ads).
  - Linked to the user: Yes.
  - Used for tracking: **Yes**.

From 0.2.2 (owner decision 2026-11-29: the Facebook SDK, behind the same
Share usage statistics switch, in `apps/mobile/src/lib/adTools.ts`). **Declared 2026-11-29** in App Store
Connect: Diagnostics → **Crash Data** and **Other Diagnostic Data** (purpose
Analytics, linked to the user, not used for tracking), for the Facebook SDK's
own crash and diagnostic reports; the other four types were already right.

- Microsoft Clarity was in the apps from 0.2.2 and was removed on 2026-12-26. It
  changes no answer: every type it used is still used by Google Analytics.
- Facebook SDK (`react-native-fbsdk-next`, Meta app "PromptSpend") adds to
  Product Interaction (install, app open, session length, and one event of
  ours: a price-alert sign-up as `fb_mobile_complete_registration`, no
  parameters), Device ID (the IDFA; the SDK's own anonymous ID) and Coarse
  Location (from the IP address), purposes Analytics, Third-Party
  Advertising and Developer's Advertising or Marketing, **used for tracking: Yes** (already the answer for all three).
  On iPhone `adTools.ts` starts it, turns on its automatic events and sends
  the conversion only after ATT Allow; before that our code sends Meta
  nothing. Its native code still loads at launch (the `FacebookAppDelegate`
  hook on iOS, the init provider on Android) and may fetch Meta's settings;
  the config plugin keeps auto-init, automatic events and advertiser-ID
  collection off. In Meta's app settings, automatic advanced matching and
  codeless events must stay off. Before filling in the forms, check the Xcode
  Archive privacy report and the Google Play SDK Index entries for both SDKs:
  Meta's SDK may also send its own diagnostics, which could add Crash Data /
  App info and performance.
- The ATT prompt now names both: "Lets Google Analytics and Meta use this
  device's advertising identifier to measure which ads and links bring people
  to PromptSpend and to build ad audiences. Neither ever receives anything you
  type or paste."

From 0.2.7 (owner decision 2026-12-30: Firebase Crashlytics, behind the same
switch, in `apps/mobile/src/lib/crashReports.ts`). **To change when 0.2.7 is
submitted, not before:** tick **App Functionality** as a second purpose for
Diagnostics → **Crash Data** and **Other Diagnostic Data**. Google's own privacy
file for Crashlytics declares those two types, that purpose, not linked, not
used for tracking, and Apple lists "minimize app crashes" under App
Functionality. Nothing else changes:

- **Linked to the user stays Yes.** Crashlytics alone would be No (no account,
  no user ID set, its random ID is not tied to the advertising identifier), but
  Apple takes one answer per type for the whole app, and the Facebook SDK's own
  reports of the same two types are declared as linked.
- Used for tracking stays No for both. No new data type, no new permission.

### App usage statistics

From the release that adds the **Share usage statistics** switch, the app
reports to the PromptSpend Google Analytics property (p561559697) through
Firebase Analytics (`@react-native-firebase/analytics`, Firebase project
`promptspend`; streams "PromptSpend iOS" 16232777068 and "PromptSpend Android"
16232765586). `apps/mobile/src/lib/usageStats.ts` sends only screen names and
a short list of fixed events, each value from a closed list: `share`,
`tutorial_complete`, `alert_signup_sent`, `link_open`, `opened_from_link`,
`estimate_changed`, `input_mode`, `scenario_saved`, `scenario_reopened`,
`savings_applied` and `prices_unavailable`. Firebase adds its app-instance ID, device and OS details,
app version, language, and coarse location from the masked IP address.

What it does not do, and how that is enforced:

- Advertising identifier, from 0.2.1 (owner decision 2026-11-29): the
  Firebase plugin is built with ad-ID support (AdSupport on iOS), Android keeps
  the `AD_ID` permission, and `google_analytics_adid_collection_enabled` is true
  in `apps/mobile/firebase.json`. Ad storage, ad user data and ad
  personalization start denied there; `usageStats.ts` grants them on Android
  while statistics are on, and on iPhone only after Allow. `google_analytics_ssaid_collection_enabled`,
  `analytics_idfv_collection_enabled` and ad-network registration stay false.
- On iPhone, App Tracking Transparency (`expo-tracking-transparency`): the app
  asks once, a few seconds after launch and only while statistics are on, and
  until the answer is Allow `usageStats.ts` tells Firebase that ad storage, ad
  user data and ad personalization are denied, so no IDFA is read and nothing
  is used for advertising. The prompt text (`NSUserTrackingUsageDescription`)
  is (from 0.2.2, naming Meta): "Lets Google Analytics and Meta use this
  device's advertising identifier to measure which ads and links bring people
  to PromptSpend and to build ad audiences. Neither ever receives anything you
  type or paste."
  `firebase.json` keeps the three ad defaults false, so each launch starts
  denied and only `usageStats.ts` grants them; the answer is re-read whenever
  the app returns to the front.
- Collection is off at launch (`analytics_auto_collection_enabled: false`) and
  is switched on only after the saved choice is read, so a person who turned
  statistics off sends no statistics, not even a first-open event. On iPhone
  Google's code still registers its random installation ID with Google the first
  time the app opens, even with the switch off, which shows Google the phone's IP
  address (not checked on Android; the privacy policy says both). With it on,
  Firebase also sends its automatic events (first_open, session_start,
  user_engagement, app_update, os_update, and on Android app_clear_data and
  app_remove). Turning it off also clears Firebase's on-device analytics
  identifier and data.
- `scripts/lib/privacy-config.test.ts` fails if any other file loads Firebase
  Analytics, any other analytics or advertising library is added, or any of
  those settings changes from what is described here.

**Google signals.** It is on in the property (Andrew's "Option B",
2026-10-29), and since #342 the website uses it too. Google's guidance says Firebase
Analytics "conditionally collects signed-in account information if Google
Signals is enabled", which is why the answers above say the data is linked to
the user while it stays on. Since 0.2.1 the advertising identifier links the
data too, so switching Google signals off would no longer make the analytics
answers "Not linked to you"; it would still drop the Google Play "User IDs"
line below.

Evidence for those answers:

- No account SDK is declared in the mobile dependency graph. From 0.2.7 the
  crash-reporting SDK is Firebase Crashlytics: off until the saved switch is
  read, no user ID, custom value or log line, JavaScript error messages kept out,
  and on Android neither of the reports that copy the app's memory
  (`apps/mobile/plugins/with-crash-report-limits.js`). The app also reports errors in its own JavaScript to PromptSpend's alert
  service (`src/lib/errorReports.ts`): version, platform, update, screen, kind
  of error and position in the code, behind the same switch. That fits the
  **Crash Data** and **Crash logs** types already declared below, so no store
  answer changes; confirm that at the next submission. Firebase Analytics is limited as described under "App usage
  statistics", and from 0.2.1 sends the advertising identifier (iPhone: only
  after Allow). Meta's Facebook SDK (attribution and one conversion event; on
  iPhone only after Allow) follows the same switch, as described above.
- Pasted prompt, user-message, and response text remain in component state and
  never enter catalog requests, persistence, URLs, or share builders.
- Saved scenarios and appearance choices stay in app-local storage.
- Public catalog requests send no scenario or prompt payload.
- User-initiated sharing is handed to the operating-system share sheet.
- Predetermined external resources open in a system browser.
- An optional alert flow transmits the entered email address and preferences to
  PromptSpend's Cloudflare-hosted service. It does not transmit prompt text,
  saved scenarios, contacts, advertising identifiers, or precise location (the
  alert service never receives the advertising identifier).

These answers come from reading the code. A network trace of the released app has
not been recorded here, so take one before the next submission, inspect the
final iOS privacy manifest, and repeat the privacy tests against the exact
release candidate. Apple requires one app-level answer that
includes third-party partner behavior across supported platforms.

**Over-the-air update check (from the first release built with expo-updates).**
Each launch sends a request to `https://updates.promptspend.dev/manifest`,
PromptSpend's own Cloudflare Worker. It carries the platform, app/runtime
version and, added by expo-updates itself, a random per-install ID
(`EAS-Client-ID`) plus the message of any failed update launch. The Worker
never reads those headers and has logging and Logpush disabled, so nothing is
retained beyond serving the request. Apple defines "collect" as transmitting
data in a way that allows access _for longer than necessary to service the
request in real time_, so this draft adds **no** Apple data type for it. If the
Worker is ever changed to log requests, that stops being true: declare
Identifiers → Device ID (App Functionality, not linked, not tracking) first.

Privacy Policy URL: `https://promptspend.com/privacy/`

User Privacy Choices URL: `https://promptspend.com/support/`. The support and
privacy pages explain in-app management and deletion. This is not an account;
unsubscribing deletes the alert address and preferences.

Tracking: **Yes, from 0.2.1.** ATT permission: requested
(`NSUserTrackingUsageDescription` above). The IDFA is read and ad consent
granted only after the person taps Allow. The App Store privacy label marks
Product Interaction, Device ID and Coarse Location as "Used to Track You".

## Google Play Data Safety answers

- Does the app collect or share required user-data types? **Yes: an optional
  email address for app functionality, and usage statistics for analytics
  and, from 0.2.1, advertising or marketing.** Firebase normally acts as
  PromptSpend's service provider, which Google's form does not count as
  sharing. **But** the account's "Google products & services" data-sharing
  option is on (controller-to-controller terms accepted 2026-10-29), so Google
  also receives app data as an independent controller. While that stays on,
  answer **shared: Yes** (with Google, for improving its products) for every
  analytics data type below; switch it off and every "shared" answer can be
  No.
- App activity → **App interactions**: collected, shared (see above), not
  processed ephemerally, optional (on by default; users can switch it off in
  the app; re-read Google's live help text on "optional" when filling it in),
  purposes Analytics and (from 0.2.1) Advertising or marketing.
- Location → **Approximate location** (derived by Google from the masked IP
  address): collected, shared (see above), not ephemeral, optional, purposes
  Analytics and (from 0.2.1) Advertising or marketing.
- Personal info → **User IDs**: declare **only while Google signals is on**
  (Google's own guidance: Firebase "conditionally collects signed-in account
  information if Google Signals is enabled"): collected, shared (see above),
  optional, purposes Analytics and (from 0.2.1) Advertising or marketing.
- Advertising ID (App content > Advertising ID): **Yes, from 0.2.1**; the
  manifest keeps `com.google.android.gms.permission.AD_ID`. Purposes:
  Analytics; Advertising or marketing. Declare it under Data safety too, as
  Device or other IDs (below), purposes adding Advertising or marketing.
- From 0.2.2 (Microsoft Clarity, also declared then, was removed on
  2026-12-26; its data types stay declared for Google Analytics): the Facebook SDK (Meta: App interactions,
  Device or other IDs, Approximate location, purposes Analytics and
  Advertising or marketing). Meta receives the data as a third party, so
  **shared: Yes** (with Meta) for those three types whatever the Google
  data-sharing setting. **Declared 2026-11-29:** App info and performance →
  **Crash logs** and **Diagnostics** (collected and shared, not ephemeral,
  optional, purpose Analytics), for the Facebook SDK's own reports.
- From 0.2.7 (Firebase Crashlytics): **no answer changes.** Crash logs,
  Diagnostics and Device or other IDs are already declared as collected, and
  Google Play's purpose "Analytics" already covers finding and fixing crashes.
  Data Crashlytics sends to PromptSpend's own Firebase project is a service
  provider's, which the form does not count as sharing; "shared: Yes" stays for
  the Facebook SDK's reports. Confirm the three entries at submission.
- Do you provide a way for users to request that their data is deleted? **Yes**,
  with the address `https://promptspend.com/support/`, whose "Delete your data"
  section says how. Alert data is deleted by the person, in the app or from any
  alert email; anything else is asked for by email. On 2026-12-28 the public
  listing said "Data can't be deleted", which is wrong.
- Contains ads (App content > Ads): **No**; the app shows no ads.
- Is user data encrypted in transit? **Yes; public network requests use HTTPS**.
- Does the app provide account creation? **No**.
- Account-deletion URL required? **No native account is created.** The in-app
  unsubscribe action deletes the optional alert address and preferences, and
  the privacy/support URL documents that deletion path.
- Privacy policy: `https://promptspend.com/privacy/`.
- **Device or other IDs**: collected, shared with Google while the
  data-sharing option is on (see above), **not** processed
  ephemerally, required, purposes **App functionality**, **Analytics** and,
  from 0.2.1 (the advertising ID), **Advertising or marketing**.
  Two things send one: the over-the-air update check (expo-updates adds a
  random per-install ID that PromptSpend's server never keeps; on its own
  that would be "processed ephemerally", see `docs/MOBILE_OTA_UPDATES.md`) and
  Firebase Analytics' app-instance ID, which Google keeps. Because the form
  takes one answer per data type, the analytics use decides it: not
  ephemeral. "Required" because the update check cannot be switched off,
  although the analytics use can.

Google defines collection broadly as transmitting user data off-device,
including third-party SDK behavior. On-device prompt processing remains outside
that definition, while the optional email-alert flow is reportable. Declare the
email as optional, encrypted in transit, retained until unsubscribe, and used
only for app functionality. Before a new submission, check these answers against the
final Android manifest, SDK inventory and network trace.

The Data Safety form is required for closed, open, and production tracks even
when an app collects no data. An app exclusively on the internal track is
exempt, but the form and live privacy policy must be complete before expansion.

## Content-rating draft

Expected result: Apple's lowest general-audience rating and Google Play/IARC
Everyone, subject to the stores' calculated regional results.

Questionnaire basis:

- No violence, sexual content, profanity, drugs, gambling, contests, loot
  boxes, horror, medical treatment, or mature themes.
- No ads or user-generated public content.
- No chat, anonymous communication, or user-to-user messaging inside the app.
- No unrestricted browser; only predetermined resources open in a system
  browser. The operating-system share sheet is not an in-app social network.
- No in-app purchase or real-money transaction.
- Published model prices and cost forecasts are technical information, not
  banking, investing, lending, or financial-account functionality.

Answer the live questionnaire from the release-candidate feature set. If the
app later adds a free-form web browser, community content, native alerts with
user preferences, accounts, or media, retake both rating questionnaires.

## Other declarations

- Export compliance: `ITSAppUsesNonExemptEncryption` is false. PromptSpend uses
  operating-system HTTPS and does not implement non-exempt cryptography.
- Advertising identifier: used from 0.2.1 (owner decision 2026-11-29): IDFA after App Tracking Transparency Allow on iOS; Android's advertising ID with the `AD_ID` permission.
- Government/medical/news/children categories: not applicable.
- Content rights: screenshots and brand artwork must be created from the app;
  provider names and pricing are factual references backed by source links.
- Accessibility claims: leave unchecked until every matching row in
  `MOBILE_ACCESSIBILITY.md` has physical evidence.
- Availability: start with countries where the owner is prepared to provide
  support and satisfy trader/tax requirements. Do not select China mainland
  without the required compliance review.

## Official requirements reviewed

- Apple App information and metadata limits:
  <https://developer.apple.com/help/app-store-connect/reference/app-information/app-information>
  and
  <https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information>
- Apple screenshots:
  <https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications>
- Apple privacy responses:
  <https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/>
- Apple age rating:
  <https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating/>
- Google Play listing assets:
  <https://support.google.com/googleplay/android-developer/answer/9866151>
- Google Data Safety:
  <https://support.google.com/googleplay/android-developer/answer/10787469>
- Google content rating:
  <https://support.google.com/googleplay/android-developer/answer/9859655>
