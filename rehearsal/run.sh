#!/usr/bin/env bash
# rehearse.sh <android|ios>: store build -> update -> rollback -> update again.
# Expects: $W/phone and $W/update checkouts, $W/key, the app installed.
set -euo pipefail
platform=$1
here=$(cd "$(dirname "$0")" && pwd)
export GROUP_FILE=$W/group FAKE_R2=$W/r2 LOG=$W/out/server.log PROMPTSPEND_UPDATES_KEY=$W/key/private-key.pem
mkdir -p "$FAKE_R2" "$W/out"; touch "$LOG"
WORKER=$W/update/updates/src/index.ts nohup node "$here/server.mjs" > "$W/out/server.err" 2>&1 &
sleep 3
failed=''
# A slow Mac can need minutes to start Maestro's driver, and a lost one hangs.
export MAESTRO_DRIVER_STARTUP_TIMEOUT=600000
said() { echo "### $*" | tee -a "$LOG"; }
from=update # which checkout publishes
publish() { (cd "$W/$from/apps/mobile" && node scripts/publish-update.mjs --platform "$platform" "$@"); }
flow() { SHOT=$1; shift; said "$SHOT"; (cd "$W/out" && perl -e 'alarm 900; exec @ARGV' maestro test --test-output-dir "$W/out/$SHOT" -e SHOT="$SHOT" "$@") || { said "FAILED $SHOT"; failed="$failed $SHOT"; }; sleep 25; }
mode=${2:-all}
if [ "$platform" = ios ]; then # start the driver once; nothing is tested here
  printf 'appId: com.apple.Preferences\n---\n- launchApp\n- stopApp\n' > "$W/warm.yaml"
  for try in 1 2 3; do perl -e 'alarm 900; exec @ARGV' maestro test "$W/warm.yaml" > /dev/null 2>&1 && break; echo "driver not ready, try $try"; sleep 10; done
fi
if [ "$mode" = second ]; then
  # What the phone shows while it opens, about once a second, without Maestro.
  opening() { # <name>
    local dir=$W/out/opening-$1; mkdir -p "$dir"; said "OPENING $1"
    if [ "$platform" = ios ]; then xcrun simctl terminate booted com.promptspend.app || true; else adb shell am force-stop com.promptspend.app; fi
    sleep 2
    if [ "$platform" = ios ]; then xcrun simctl launch booted com.promptspend.app
    else adb shell monkey -p com.promptspend.app -c android.intent.category.LAUNCHER 1 > /dev/null; fi
    for i in $(seq -w 1 20); do
      if [ "$platform" = ios ]; then xcrun simctl io booted screenshot "$dir/$i.png" > /dev/null 2>&1 || true
      else adb exec-out screencap -p > "$dir/$i.png" || true; fi
      echo "$i $(date -u +%H:%M:%S)" >> "$dir/times.txt"; sleep 0.7
    done
  }
  want() { # the words the first update used, as a pattern that keeps every digit
    [ -s "$W/out/probe-saved-$1.json" ] || { echo "NOTHING NOTED FOR $1"; return; }
    LC_ALL=C sed 's/[^A-Za-z0-9 ]/./g' "$W/out/probe-saved-$1.json"
  }
  same() { # <step> <flow>: the saved estimates still open with the costs noted before
    flow "$1" -e WANT_STORE="$(want store)" -e WANT_HIGH="$(want high)" -e WANT_OLD="$(want old)" "$here/flows/$2.yaml"
  }
  # The second update on top of the first: 10%, back, 10% again, everyone, back.
  flow s01-store-first-use "$here/flows/1-store-first-use.yaml"
  said PUBLISH-FIRST; publish --not-on-main rehearsal --message first
  before=$(wc -l < "$LOG")
  flow s02-download-first -e SAVED=1 "$here/flows/launch-store.yaml"
  # The first signature check on a newly started iPhone can keep its certificate
  # service busy for minutes, and closing the app stops the download. So the app
  # stays open, on the store version, until the update is on the phone.
  got=''
  for _ in $(seq 200); do tail -n +"$((before + 1))" "$LOG" | grep -q '"/assets/' && got=yes && break; sleep 3; done
  [ -n "$got" ] || { said 'FAILED the first update was never downloaded'; failed="$failed no-download"; }
  sleep 20
  flow s03-first-update -e SAVED=1 "$here/flows/launch-update.yaml"
  flow s04a-save-old-example "$here/flows/save-old-example.yaml"
  flow s04b-save-high-in-first "$here/flows/save-high-first.yaml"
  flow s04c-note-the-costs "$here/flows/note-all.yaml"
  for kept in store high old; do said "NOTED $kept: $(cat "$W/out/probe-saved-$kept.json" 2> /dev/null)"; done
  from=second
  said 'SECOND AT 10%'; publish --not-on-main rehearsal --rollout 10 --message second
  echo 7 > "$GROUP_FILE"
  flow s05-outside-the-share "$here/flows/home.yaml"
  flow s06-outside-again -e SAVED=3 "$here/flows/launch-update.yaml"
  echo 1 > "$GROUP_FILE"
  flow s07-inside-the-share "$here/flows/home.yaml"
  opening s08-second-update
  flow s08a-second-update -e SAVED=3 "$here/flows/launch-second.yaml"
  same s08b-same-costs same-all-second
  flow s09-save-in-second "$here/flows/save-high-second.yaml"
  said 'BACK TO THE FIRST UPDATE'; publish --rollback-to-previous --message back
  flow s10-told-to-go-back "$here/flows/home-second.yaml"
  opening s11-first-again
  flow s11a-first-update-again -e SAVED=4 "$here/flows/launch-update.yaml"
  same s11b-same-costs same-all-first
  rm "$GROUP_FILE"
  said 'WIDENING NOW MUST BE REFUSED'
  if publish --set-rollout 100; then said 'FAILED it was not refused'; failed="$failed widen"; fi
  said 'SECOND AT 10% AGAIN'; publish --not-on-main rehearsal --rollout 10 --message second-again
  said 'SECOND AT 100%'; publish --set-rollout 100
  flow s12-download-second "$here/flows/home.yaml"
  opening s13-second-for-all
  flow s13a-second-update-for-all -e SAVED=4 "$here/flows/launch-second.yaml"
  same s13b-same-costs same-all-second
  said 'BACK FROM 100%'; publish --rollback-to-previous --message back-from-everyone
  flow s14-told-to-go-back "$here/flows/home-second.yaml"
  flow s15a-first-update-again -e SAVED=4 "$here/flows/launch-update.yaml"
  same s15b-same-costs same-all-first
  # A phone that never took the first update: store version straight to the second.
  said 'SECOND FOR EVERYONE, PHONE ON THE STORE VERSION'; publish --not-on-main rehearsal --message second-for-store-phones
  flow s16-store-first-use "$here/flows/1-store-first-use.yaml"
  sleep 60 # the store version downloads it in the background
  opening s17-store-to-second
  flow s17a-store-to-second -e SAVED=1 "$here/flows/launch-second.yaml"
  same s17b-same-cost same-store
  [ -z "$failed" ] || { echo "failed:$failed"; exit 1; }
  exit 0
elif [ "$mode" = all ]; then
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
  rm -f "$GROUP_FILE"
  if [ "$mode" = second-seven ]; then from=second; publish --not-on-main rehearsal --message second-for-everyone; fi
  # The seven maintained flows, on the downloaded update. $W/waits.* waits for
  # the update at launch, so a flow that starts from an empty phone runs it.
  [ -d "$FAKE_R2/releases" ] || publish --not-on-main rehearsal --message rehearsal
  cp -R "$W/$from/apps/mobile/maestro" "$W/maestro"
  python3 "$here/adapt-flows.py" "$W/maestro" "$platform"
  for file in "$W"/maestro/${FLOWS:-[1-7]}*.yaml; do flow "seven-$(basename "$file" .yaml)" "$file"; done
  if [ "$mode" = second-seven ]; then
    # The alerts page. The live service is out of reach here, so first without one.
    flow alerts-dead "$here/flows/alerts-dead.yaml"
    if [ -f "$W/second/apps/mobile/src/data/alertMediaModels.ts" ]; then
      # The same code bundled with this machine's address for the alert service
      # (the app's own setting), in a fresh cache so the address is not an old one.
      said 'ALERTS WITH A STAND-IN SERVICE'; mkdir -p "$W/tmp-alerts"
      TMPDIR=$W/tmp-alerts EXPO_PUBLIC_ALERTS_API=http://127.0.0.1:8787 publish --not-on-main rehearsal --message alerts-stand-in
      grep -rlq '127.0.0.1:8787' "$FAKE_R2" || { said 'FAILED the stand-in address is not in the update'; failed="$failed stand-in"; }
      flow alerts-download "$here/flows/home-second.yaml"
      flow alerts-media "$here/flows/alerts-media.yaml"
      if [ "$platform" = android ]; then
        # An extra, not part of the pass: its result is printed, and does not fail the run.
        kept_failed=$failed
        sed "s#\${FRESH}#$W/maestro/steps/start-fresh.yaml#; s#runFlow: alerts-list#runFlow: $here/flows/alerts-list#" "$here/flows/alerts-offline.yaml" > "$W/alerts-offline.yaml"
        flow alerts-offline "$W/alerts-offline.yaml"
        [ "$failed" = "$kept_failed" ] && said 'EXTRA alerts-offline: passed' || said 'EXTRA alerts-offline: DID NOT PASS'
        failed=$kept_failed
        adb shell cmd connectivity airplane-mode disable; sleep 20
      fi
      grep -q '"alerts":"GET /v1/config"' "$LOG" || { said 'FAILED nobody asked the stand-in'; failed="$failed no-config"; }
      if grep '"alerts":' "$LOG" | grep -v '"GET /v1/config"'; then said 'FAILED the app asked the alert service for more'; failed="$failed alerts-more"; fi
    else said 'ALERT LIST: not in this commit'; fi
  fi
fi
# Last: the same update plus a probe of the phone's engine, screen by screen.
said PROBE
cp "$here/probe.ts" "$W/$from/apps/mobile/src/lib/otaProbe.ts"
cp "$here/inventory.js" "$W/$from/apps/mobile/src/lib/otaInventory.js"
layout="$W/$from/apps/mobile/src/app/_layout.tsx"
grep -q otaProbe "$layout" || { printf "import '@/lib/otaProbe';\n" | cat - "$layout" > "$W/layout" && cp "$W/layout" "$layout"; }
git -C "$W/$from" add -A apps/mobile/src
git -C "$W/$from" -c user.name=ci -c user.email=ci@localhost commit -qm probe || true
publish --not-on-main rehearsal --message probe
export TAG_FILE=$W/tag; pkill -f server.mjs || true; sleep 1
WORKER=$W/$from/updates/src/index.ts nohup node "$here/server.mjs" >> "$W/out/server.err" 2>&1 &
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
home=home; [ "$mode" != second-seven ] || home=home-second # the redesign's Home reads differently
flow probe-download "$here/flows/$home.yaml"
tour -us
if [ "$platform" = ios ]; then
  tour -de -AppleLocale de_DE -AppleLanguages '(de-DE)'
  tour -ar -AppleLocale ar_EG -AppleLanguages '(en-US)'
fi
grep -l '"errors":\["' "$W/out"/probe-*-screen*.json && failed="$failed screen-errors" || true
[ -z "$failed" ] || { echo "failed:$failed"; exit 1; }
