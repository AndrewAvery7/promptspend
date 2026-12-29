# Release QA record: <version>

Copy this file to `RELEASE_<version>.md` for every store build.
`node scripts/release-checklist.mjs store` looks for it. Leave a row as
**Not run** when nobody ran it; never mark a row from a source-only test.

| Fact                   | iPhone | Android |
| ---------------------- | ------ | ------- |
| Build number           |        |         |
| Source commit          |        |         |
| Device and OS version  |        |         |
| Tested by, on (date)   |        |         |
| Update ID, if OTA code |        |         |

| Journey                                                                | iPhone  | Android |
| ---------------------------------------------------------------------- | ------- | ------- |
| Phone smoke flows in `apps/mobile/maestro`                             | Not run | Not run |
| Upgrade over the store version keeps saved scenarios and the watchlist | Not run | Not run |
| Prices load, and still show after reopening in airplane mode           | Not run | Not run |
| Estimate, Compare, Models, Learn and Data & Alerts open and work       | Not run | Not run |
| A shared estimate link opens in the app                                | Not run | Not run |
| Largest text size, then VoiceOver or TalkBack, on Home and Estimate    | Not run | Not run |
| Price-alert form reaches the check-your-email step                     | Not run | Not run |
| The app downloads and runs a signed update                             | Not run | Not run |

Failures, with a redacted screenshot or trace:

- None recorded.
