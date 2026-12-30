# Over-the-air updates for the PromptSpend app

The app can receive new JavaScript and assets without a store release. Updates
come from PromptSpend's own server, not Expo's hosted service, and the app runs
only updates signed with PromptSpend's key.

| Piece                   | Where                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| Update server           | `updates/`, the Cloudflare Worker `promptspend-updates` at `https://updates.promptspend.dev` |
| Storage                 | R2 bucket `promptspend-updates`                                                              |
| App configuration       | `apps/mobile/app.json` → `runtimeVersion`, `updates`                                         |
| Signing certificate     | `apps/mobile/certs/certificate.pem` (in the repo; public)                                    |
| Signing private key     | On the maintainer's computer and in the password manager (never in the repo)                 |
| Publish / rollback tool | `apps/mobile/scripts/publish-update.mjs`                                                     |
| Protocol                | [Expo Updates v1](https://docs.expo.dev/technical-specs/expo-updates-1/)                     |

## What needs a store release, and what does not

| Change                                                          | How it reaches phones             |
| --------------------------------------------------------------- | --------------------------------- |
| Prices, models, retirements, names, flags                       | Nothing. The live catalog does it |
| App screens, wording, logic, bug fixes (JavaScript/TypeScript)  | Over-the-air update               |
| Images and fonts the app bundles                                | Over-the-air update               |
| Adding or upgrading a native package, Expo SDK upgrade          | Store release                     |
| `app.json` changes (icons, permissions, plugins, links, splash) | Store release                     |
| Anything touching `certs/certificate.pem` or the signing key    | Store release                     |

When unsure, it is a store release. An update that needs native code the build
does not have crashes on launch. expo-updates then falls back to the build's
own code, but that is a recovery, not a plan.

## Runtime versions: which phones get an update

`runtimeVersion` uses the `appVersion` policy, so the runtime version **is** the
`version` in `app.json`. An update published from a checkout at version 0.2.0
reaches only store builds of 0.2.0.

That makes one rule non-negotiable: **every store release bumps `version`**.
It already does, because the stores require it. If native code changed without
a version bump, an update could land on a build it does not fit.

### The guard

`apps/mobile/store/native-builds.json` holds, for each store build, the commit
it was made from and a fingerprint of everything native in it (Expo's
`@expo/fingerprint`: native packages and their versions, `app.json`, config
plugins, embedded fonts and icons). Three things read it:

- **`publish-update.mjs`** refuses to publish unless the fingerprint matches
  the store build of that version on each platform, the commit is on `main`, CI
  has passed on that app code, and nothing is uncommitted. `--check` asks the
  question without doing anything.
- **`npm run check:release`**, which CI runs on every pull request, fails when a
  native change arrives without a new `version`. That includes a routine Expo
  patch: on December 28, 2026 the weekly drift job moved `expo-updates` and six
  other native packages on `main`, two days after the 0.2.6 builds.
- **The weekly bots.** While the version is one the stores have, Expo's patches
  wait on the branch `bot/expo-patches` for the next store build, and a security
  fix that touches native code is reported instead of applied.

The Android build workflow records its own build. After an iPhone build, record
it from a checkout of the commit that was built:

```powershell
node scripts/record-store-build.mjs --platform ios --build-number 36
```

The 0.2.6 records were made afterwards, from commit `da4de9d`. The Android build
log names that commit. Expo's record of iPhone build 35 names it too, and the
fingerprint Expo took of that build equals one made from a clean checkout of it.

The first release that contains expo-updates is the first that can receive
updates. Builds made before it (0.1.0, 0.1.1) never ask.

### The Expo SDK 58 jump (0.2.0)

`main` moved from Expo SDK 57 (React Native 0.86) to SDK 58 (React Native 0.88)
at app version **0.2.0**, so it can only reach store builds of 0.2.0. Phones
running 0.1.x carry SDK 57 native code and a different runtime version: they
never receive 0.2.0 code, and must never be sent it. Two consequences:

- Until the 0.2.0 store builds are live and installed, an update published from
  `main` reaches nobody. Do not treat it as a way to ship the SDK 58 work.
- A JavaScript fix that 0.1.2 phones still need is published from a checkout of
  the last SDK 57 commit (`a692ee9`, the tip of `main` before the upgrade) with
  the fix applied there, never from `main` (the script asks for
  `--not-on-main "<why>"`, and still wants a store-build record). `app.json` there says 0.1.2, so the
  script targets the right runtime. Stop doing this once 0.1.2 is no longer in
  use.

Because the SDK changed, the first update published after the 0.2.0 store
builds ship doubles as the check that code signing still works on SDK 58:
run `node scripts/publish-update.mjs --verify` and confirm a phone running the
0.2.0 build accepts it.

## Publish an update

From a clean checkout of `main` that has the fix merged:

```powershell
New-Item -ItemType Directory -Force C:\dev\ota-temp | Out-Null
$env:TEMP = "C:\dev\ota-temp"
$env:TMP = $env:TEMP
Set-Location "<your checkout>\apps\mobile"
npm.cmd ci
Set-Location ..\..\updates
npm.cmd ci
Set-Location ..\apps\mobile
node scripts/publish-update.mjs --dry-run --message "What changed, in one line"
node scripts/publish-update.mjs --message "What changed, in one line"
```

The bundle is a public download and records the temporary folder it was built
in. The first three lines keep your Windows user name out of it.

The script:

1. Exports the bundle.
2. Uploads each file under its SHA-256.
3. Signs the manifest and checks that signature against `certs/certificate.pem` before publishing.
4. Fetches the result back from the live server and verifies it as a phone would.

`--platform ios` or `--platform android` limits it to one platform.

`node scripts/release-checklist.mjs update` runs the checks that can be
automated and lists the ones that cannot.

Phones download the update in the background the next time the app opens, and
run it the time after that. When a download finishes while the app is open, a
small bar offers "An improved version is ready · Restart". The app never
restarts by itself, and the bar waits while the keyboard is open, because a
restart clears pasted text.

### Start with a share of phones

```powershell
node scripts/publish-update.mjs --rollout 10 --message "What changed"
node scripts/publish-update.mjs --set-rollout 50
node scripts/publish-update.mjs --set-rollout 100
```

Each phone draws a group from 0 to 19 at random, once, and sends only that
number with its update checks (`src/lib/appUpdates.ts`). A twentieth of all
phones share each number, so it identifies nobody. The server offers the new
update to the groups inside the share and keeps everyone else on what was live
before. A phone that has not drawn a group yet (its first launch, or code from
before this existed) waits for 100%. So the **first** update that contains this
code cannot itself be rolled out gradually; publish it in full.

The share needs the update server from this repository version. The script asks
the server first and refuses if it is older, because an older one would send the
update to everybody.

Needs `wrangler` logged in with access to the `promptspend-updates` R2 bucket
(`npx wrangler whoami` from `updates/`). Each run keeps a copy under
`history/<version>/<platform>/` in R2, with the commit and message.

## Roll back

To the update before the current one:

```powershell
node scripts/publish-update.mjs --rollback-to-previous --message "Why"
```

The earlier files are still on the server; they are signed again with a new date,
because phones only move to something newer than what they have. Updates
published before December 29, 2026 are not in the index this uses.

To the store build:

```powershell
node scripts/publish-update.mjs --rollback --message "Why"
```

This publishes a signed `rollBackToEmbedded` directive. Like an update, it takes
two launches: a phone hears about it on the first and runs the code its store
build shipped with on the second. Saved scenarios stay. To recover, fix the
problem and publish a normal update, which replaces the directive.

`node scripts/publish-update.mjs --verify` checks what is live without changing
anything. The service-health workflow does the same four times a day for every
version the stores have (`scripts/check-live-updates.mjs`) and opens an issue if
a signature, a file, the platform or the version is wrong.

The platform and version are part of what is signed, so an iPhone update copied
to the Android address, or an old version's update to a new one, is refused by
the server and reported by the check, though its signature is good. Updates
signed before December 29, 2026 name no platform and are still accepted.

## The signing key

- The private key signs every update. With it, anyone could run code on every
  phone that has the app. It is on the maintainer's computer, outside every
  repository, with a copy in the password manager (confirmed December 29, 2026).
  Where exactly is not written here on purpose: this repository is public. The
  publish script finds it, or takes its place from `PROMPTSPEND_UPDATES_KEY`.
- If both copies are lost, no further updates can be published to existing builds. Publishing resumes only from a new store
  release carrying a new certificate.
- If it leaks: generate a new pair, commit the new certificate, bump `version`
  and ship a store release. Then publish a rollback to the old versions if
  anything suspicious was published.
- The certificate is valid for 10 years (to 2036). Builds carrying an expired
  certificate stop accepting updates. They keep working, but on the code they
  shipped with.

Regenerating (only for rotation):

```powershell
Set-Location "<your checkout>\apps\mobile"
npx.cmd expo-updates codesigning:generate --key-output-directory "<the key folder>" --certificate-output-directory certs --certificate-validity-duration-years 10 --certificate-common-name "Crestwood Holdings Management LLC - PromptSpend updates"
```

## Privacy

On every launch, expo-updates sends a random per-install ID (`EAS-Client-ID`).
If an earlier update failed to launch, it also sends that error message. The
Worker never reads either. Its `observability` and `logpush` are off in
`updates/wrangler.jsonc`, so no request log exists, and the privacy policy says
so. **Do not turn logging on without updating the privacy policy and the
Apple / Google privacy answers first**; see `STORE_RELEASE_PACKAGE.md`.
`apps/mobile/scripts/check-release.mjs` fails the release check if the app
points anywhere but `updates.promptspend.dev`, or if signing is removed.

## Deploying the server

A merge to `main` that changes `updates/` deploys it (`deploy-services.yml`),
then checks that every live update still verifies. By hand:

```powershell
Set-Location "<your checkout>\updates"
npm.cmd ci
npm.cmd run verify
npx.cmd wrangler deploy
```

The R2 bucket was created once with `npx wrangler r2 bucket create
promptspend-updates`. Deploying the Worker changes nothing a phone runs. Only
a publish does that.
