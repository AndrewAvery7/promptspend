# Phone smoke flows

Seven [Maestro](https://docs.maestro.dev) flows that drive the installed app:
first launch, paste and estimate, compare, save and reopen, a shared link,
airplane mode, and opening with a keyboard. They answer "does this build still open and work", which no
Jest test can.

**On GitHub:** Actions, then _Mobile smoke_, builds a throwaway Android app from
the chosen commit and runs them all on an emulator. It also runs by itself on a
pull request that changes the app's packages or these flows. That build has its
own signing, is never uploaded anywhere, asks for no update, and has the
analytics services switched off so a test is not counted as a visitor
(`scripts/prepare-smoke-build.mjs`).

The job also fails when the phone's log says React Native lost track of a view,
even if every flow passed. In December 2026 that happened on 2 of about 90 clean starts, and blanked
the whole app on one: React Native 0.88 can lose a view that changes the moment
it is created
([pull request 60019](https://github.com/react/react-native/pull/60019)).
`src/app/index.tsx` avoids the case that hit this app. Opening the app twenty times
in a row, even on a busy phone, did not bring it back, so there is no flow for it.

**On a phone:** install the build to test, connect the phone, then run

```
maestro test apps/mobile/maestro
```

Flow 6 switches airplane mode itself on Android. An iPhone cannot be switched
from outside, so do that one by hand. The flows erase the app's data first:
export saved estimates from Settings before running them on your own phone.

Record the result in the version's file under `docs/qa/`.

`later/week-offline.yaml` is not part of that command: on GitHub it runs last, with
the emulator offline and its clock a week ahead, and looks for the date on old
prices.

`src/lib/mobile/smokeFlows.test.ts` fails when a flow names a label the app no
longer has.
