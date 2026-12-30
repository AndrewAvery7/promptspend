#!/usr/bin/env bash
# rehearse.sh <android|ios>: store build -> update -> rollback -> update again.
# Expects: $W/phone and $W/update checkouts, $W/key, the app installed.
set -euo pipefail
platform=$1
here=$(cd "$(dirname "$0")" && pwd)
export FAKE_R2=$W/r2 LOG=$W/out/server.log PROMPTSPEND_UPDATES_KEY=$W/key/private-key.pem
mkdir -p "$FAKE_R2" "$W/out"; touch "$LOG"
WORKER=$W/update/updates/src/index.ts nohup node "$here/server.mjs" > "$W/out/server.err" 2>&1 &
sleep 3
failed=''
said() { echo "### $*" | tee -a "$LOG"; }
publish() { (cd "$W/update/apps/mobile" && node scripts/publish-update.mjs --platform "$platform" "$@"); }
flow() { SHOT=$1; shift; said "$SHOT"; (cd "$W/out" && maestro test --test-output-dir "$W/out/$SHOT" -e SHOT="$SHOT" "$@") || { said "FAILED $SHOT"; failed="$failed $SHOT"; }; sleep 25; }
if [ "${2:-all}" != seven ]; then
  flow 1-store-first-use "$here/flows/1-store-first-use.yaml"
  said PUBLISH; publish --not-on-main rehearsal --message rehearsal
  flow 2-launch-after-publish -e SAVED=1 "$here/flows/launch-store.yaml"
  flow 3-second-launch -e SAVED=1 "$here/flows/launch-update.yaml"
  flow 4-save-in-new-code "$here/flows/save-again.yaml"
  said ROLLBACK; publish --rollback --message rehearsal
  flow 5-launch-after-rollback "$here/flows/home.yaml"
  flow 6-second-launch-after-rollback -e SAVED=2 "$here/flows/launch-store.yaml"
  said PUBLISH-AGAIN; publish --not-on-main rehearsal --message again
  flow 7-launch-after-republish "$here/flows/home.yaml"
  flow 8-second-launch-after-republish -e SAVED=2 "$here/flows/launch-update.yaml"
  [ -z "$failed" ] || { echo "failed:$failed"; exit 1; }
  exit 0
else
  # The seven maintained flows, on the downloaded update. $W/waits.* waits for
  # the update at launch, so a flow that starts from an empty phone runs it.
  [ -d "$FAKE_R2/releases" ] || publish --not-on-main rehearsal --message rehearsal
  cp -R "$W/update/apps/mobile/maestro" "$W/maestro"
  if [ "$platform" = ios ]; then
    # The iPhone reads a whole card as one label, and a simulator has no airplane mode.
    find "$W/maestro" -name '*.yaml' -exec sed -i.bak "s/'THE RECEIPTS BEHIND THE RATES'/'.*THE RECEIPTS BEHIND THE RATES.*'/" {} +
    rm "$W/maestro/6-airplane-mode.yaml" "$W/maestro/7-open-with-a-keyboard.yaml"
  fi
  for file in "$W"/maestro/[1-7]*.yaml; do flow "seven-$(basename "$file" .yaml)" "$file"; done
fi
# Last: the same update plus a probe of the phone's engine, screen by screen.
said PROBE
cp "$here/probe.ts" "$W/update/apps/mobile/src/lib/otaProbe.ts"
cp "$here/inventory.js" "$W/update/apps/mobile/src/lib/otaInventory.js"
layout="$W/update/apps/mobile/src/app/_layout.tsx"
grep -q otaProbe "$layout" || { printf "import '@/lib/otaProbe';\n" | cat - "$layout" > "$W/layout" && cp "$W/layout" "$layout"; }
git -C "$W/update" add -A apps/mobile/src
git -C "$W/update" -c user.name=ci -c user.email=ci@localhost commit -qm probe || true
publish --not-on-main rehearsal --message probe
export TAG_FILE=$W/tag; pkill -f server.mjs || true; sleep 1
WORKER=$W/update/updates/src/index.ts nohup node "$here/server.mjs" >> "$W/out/server.err" 2>&1 &
sleep 3
tour() { # <tag> <launch arguments, iPhone only>
  tag=$1; shift; echo "$tag" > "$TAG_FILE"; said "PROBE$tag"; mkdir -p "$W/out/tour$tag"
  if [ "$platform" = ios ]; then
    xcrun simctl terminate booted com.promptspend.app || true; xcrun simctl launch booted com.promptspend.app "$@"
  else
    adb shell am force-stop com.promptspend.app; adb shell monkey -p com.promptspend.app -c android.intent.category.LAUNCHER 1
  fi
  for i in $(seq -w 1 34); do
    sleep 2
    if [ "$platform" = ios ]; then xcrun simctl io booted screenshot "$W/out/tour$tag/$i.png" > /dev/null 2>&1 || true
    else adb exec-out screencap -p > "$W/out/tour$tag/$i.png" || true; fi
    [ -f "$W/out/probe-$platform-finished$tag.json" ] && break
  done
  [ -f "$W/out/probe-$platform-finished$tag.json" ] || { said "FAILED PROBE$tag"; failed="$failed probe$tag"; }
}
flow probe-download "$here/flows/home.yaml"
tour -us
if [ "$platform" = ios ]; then
  tour -de -AppleLocale de_DE -AppleLanguages '(de-DE)'
  tour -ar -AppleLocale ar_EG -AppleLanguages '(en-US)'
fi
grep -l '"errors":\["' "$W/out"/probe-*-screen*.json && failed="$failed screen-errors" || true
[ -z "$failed" ] || { echo "failed:$failed"; exit 1; }
