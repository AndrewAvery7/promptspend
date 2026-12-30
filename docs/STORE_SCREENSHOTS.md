# PromptSpend Store Screenshot Storyboard

Status: creative direction approved by the launch specification; Play icon and
feature graphic are ready, while final screenshots remain blocked on
release-candidate physical-device QA.

Last reviewed: 2026-09-09

## Visual direction

A plain `#EBEFF5` background, one caption in bold Space Grotesk (`#15181D`, two
lines at most) above a plain phone or tablet outline, and a real screen inside
it. No brand marks on the outline, no invented reviews, awards or provider
logos, and no screen that is not in the submitted build. The status bar reads
9:41 with full signal and battery.

`apps/mobile/scripts/store-pictures.mjs` puts the captions and the outline
around screens photographed from the app; it does not draw any screen itself.

## iPhone sequence

| Order | Caption                                 | Screen                                                                 |
| ----- | --------------------------------------- | ---------------------------------------------------------------------- |
| 1     | Know your AI bill before you build      | Home: the monthly cost, ways to pay less, examples                     |
| 2     | Compare four models. Free.              | Compare: four models ranked by monthly cost                            |
| 3     | Paste a prompt. It stays on your phone. | Estimate with Paste text chosen and a made-up support prompt filled in |
| 4     | Text, images and video                  | Images: the price list                                                 |
| 5     | Every price shows its source            | One model's page: its source, the day it was checked, its history      |
| 6     | Made for dark mode, too                 | Home in the dark                                                       |

## iPad sequence

1. Know your AI bill before you build: Estimate in two columns, sideways.
2. Compare four models. Free.: Compare in two columns, sideways.

Then 3 to 6 from the iPhone list, taken on the iPad. Do not stretch an iPhone
picture into the iPad place. Apple requires a 13-inch iPad picture because the
app declares tablet support.

## Capture sizes

Apple permits one to ten screenshots per device size with no alpha channel.
Use a supported highest-resolution size so App Store Connect can scale down:

- iPhone 6.9-inch portrait: `1320 x 2868` pixels.
- iPad 13-inch portrait: `2064 x 2752` pixels.
- iPad 13-inch landscape when used: `2752 x 2064` pixels.

Google Play:

- Phone: two to eight screenshots; use `1080 x 1920` portrait PNG or JPEG.
- 7-inch and 10-inch tablet: provide at least four true tablet screenshots per
  class for strong large-screen merchandising; use 9:16 portrait or 16:9
  landscape between 1080 and 7680 pixels.
- Feature graphic: `1024 x 500`, JPEG or 24-bit PNG with no alpha.
- Play icon: `512 x 512`, 32-bit PNG, no badges or ranking/price claims.

Prepared Google assets:

- `apps/mobile/store/assets/google-play/feature-graphic.png` — 1024 x 500,
  opaque sRGB PNG.
- `apps/mobile/store/assets/google-play/play-icon.png` — 512 x 512, opaque sRGB
  PNG derived from the shipping app icon.

## Google alt text

Under 140 characters each:

1. Home shows one AI feature's monthly cost, with cheaper options and example workloads below it.
2. Four AI models ranked by monthly cost for the same conversation, each with the difference from the cheapest.
3. A pasted support prompt with its token count and the words "stays on this phone" under each box.
4. Image models listed by price, with the company and the price of one image.
5. One model's page with its price, where the price comes from, the day it was checked and past changes.
6. The Home screen in dark colors.

## Feature graphic concept

Headline: **Know the tab before you build.**

Visual: one central cost-receipt/result surface, one compact four-model ranking,
and a restrained freshness/source cue. Keep all essential elements inside the
central safe area and use no exact promotional price, ranking, award, store
badge, or call to install. The icon must not be repeated at dominant scale.

## Final capture protocol

1. Use the exact release-candidate binary, clean installed from TestFlight or
   the Play test track—not Expo Go or a development build.
2. Seed a representative fictional scenario with no customer, credential,
   email, device, or private prompt data.
3. Confirm the catalog date and all displayed rates are internally consistent.
4. Capture on physical iPhone, iPad, and Android hardware after each screen's
   functional and accessibility check passes.
5. Remove accidental notifications, personal status-bar details, keyboard
   suggestions, and share recipients.
6. Preserve the native status bar unless a store template intentionally and
   consistently crops it. Never splice screens from different builds.
7. Verify captions describe only what the submitted binary actually does.
8. Export opaque sRGB files, validate dimensions, then inspect every upload in
   the store preview before saving.
