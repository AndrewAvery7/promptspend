#!/usr/bin/env bash
# late-error.sh <android|ios>: what a person sees when the app's own code fails
# and nothing catches it: main before the fix ($W/update) and the update to be
# sent ($W/second). Android must show the error screen; an iPhone closes the
# app, as it always did, and must open again with everything kept.
set -uo pipefail
platform=$1
here=$(cd "$(dirname "$0")" && pwd)
export GROUP_FILE=$W/group FAKE_R2=$W/r2 LOG=$W/out/server.log PROMPTSPEND_UPDATES_KEY=$W/key/private-key.pem
export MAESTRO_DRIVER_STARTUP_TIMEOUT=600000
mkdir -p "$FAKE_R2" "$W/out"; touch "$LOG"
WORKER=$W/update/updates/src/index.ts nohup node "$here/server.mjs" > "$W/out/server.err" 2>&1 &
sleep 3
failed=''
app=com.promptspend.app
bad() { echo "### FAILED $*"; failed="$failed [$*]"; }
flow() { local shot=$1 file=$2; shift 2; echo "### $shot"; (cd "$W/out" && perl -e 'alarm 900; exec @ARGV' maestro test --test-output-dir "$W/out/$shot" -e SHOT="$shot" "$@" "$here/flows/$file") || bad "$shot"; }
plant() { # <checkout> <late|early>
  local layout="$W/$1/apps/mobile/src/app/_layout.tsx"
  git -C "$W/$1" checkout -q "$(cat "$W/base-$1")" -- apps/mobile/src
  if [ "$2" = early ]; then echo "setTimeout(() => { throw new Error('planted early'); }, 3000);" >> "$layout"
  else cat >> "$layout" <<'PLANT'
// Each step leaves a word in the phone's log, so an error that shows nothing can
// be told from one that never happened.
Linking.addEventListener('url', ({ url }) => {
  console.log(`planted: link ${url}`);
  if (url.includes('plant=')) setTimeout(() => { console.log('planted: throwing'); throw new Error('planted late'); }, 0);
  if (url.includes('later=')) setTimeout(() => { console.log('planted: throwing'); throw new Error('planted late'); }, 4000);
});
const plantedErrors = (globalThis as any).ErrorUtils;
const plantedBefore = plantedErrors.getGlobalHandler();
plantedErrors.setGlobalHandler((error: unknown, fatal?: boolean) => {
  console.log(`planted: handler, fatal ${fatal}`);
  plantedBefore(error, fatal);
  setTimeout(() => console.log('planted: after the handler'), 0);
});
PLANT
  fi
  git -C "$W/$1" -c user.name=ci -c user.email=ci@localhost commit -qam "plant $2"
  (cd "$W/$1/apps/mobile" && node scripts/publish-update.mjs --platform "$platform" --not-on-main rehearsal --message "$1 $2") || bad "publish $1 $2"
}
running() { # the app's process number, empty when it is closed
  if [ "$platform" = ios ]; then xcrun simctl spawn booted launchctl list | awk -v app="$app" 'index($3, app) && $1 != "-" { print $1 }'
  else adb shell pidof $app | tr -d '\r'; fi
}
boom() {
  if [ "$platform" = ios ]; then flow "$c-link-$1" late-link.yaml -e N="$1"
  else adb shell am start -W -a android.intent.action.VIEW -d "'promptspend://estimate?plant=$1'" "$app" > /dev/null; fi
  sleep 12
}
look() { # <name>: a picture, the words on screen, and whether the app is running
  if [ "$platform" = ios ]; then xcrun simctl io booted screenshot "$W/out/$1.png" > /dev/null 2>&1; echo "$1: pid '$(running)'"; return; fi
  adb exec-out screencap -p > "$W/out/$1.png"
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb exec-out cat /sdcard/ui.xml > "$W/out/$1.xml"
  echo "$1: pid '$(running)', words: $(grep -oE '(text|content-desc)="[^"]+"' "$W/out/$1.xml" | head -8 | tr '\n' ' ')"
}
# Which update the app says it is running, from the last question it asked.
asks() { echo "$1: running $(grep '"/manifest"' "$LOG" | grep -o '"running":"[^"]*"' | tail -1), store code $(grep -o '"embedded":"[^"]*"' "$LOG" | tail -1)"; }
# The last opening must have been on the update just published, not store code.
on_update() {
  local last; last=$(grep '"/manifest"' "$LOG" | grep '"running"' | tail -1)
  local said run; said=$(grep -o '"said":"[^"]*"' <<< "$last" | cut -d'"' -f4); run=$(grep -o '"running":"[^"]*"' <<< "$last" | cut -d'"' -f4)
  [ -n "$run" ] && [ "$run" = "$said" ] || bad "$1: ran '$run', not the published '$said'"
}
# A first opening on a busy Mac can take minutes to start the download, longer
# than the app waits, and then shows store code. So open once until the update
# is on the phone, close, and only then test. Nothing is tapped or saved here.
fetch_first() {
  local before got=''; before=$(wc -l < "$LOG")
  xcrun simctl launch booted "$app"
  for _ in $(seq 200); do sleep 3; tail -n +"$((before + 1))" "$LOG" | grep -q '"/assets/' && got=yes && break; done
  [ -n "$got" ] || bad "$1: the update was never downloaded"
  sleep 20; xcrun simctl terminate booted "$app"; sleep 3
  xcrun simctl spawn booted log show --last 12m --style compact --predicate 'process == "PromptSpend"' > "$W/out/$1.simlog.txt" 2>&1
}
words() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb exec-out cat /sdcard/ui.xml; }
# One pass does not say how often. Cold start, wait, open a link, ten times each on
# the same update: the error while the link's screen is still being drawn (plant),
# the error 4 seconds later with nothing being drawn (later), and no error
# (plain). React Native drops the drawing that is waiting when an error is
# thrown, so the first is the harder case. Both must show the screen. Android only.
repeats() {
  local kind n shown top got
  mkdir -p "$W/out/repeat"
  for kind in plant later plain; do
    got=0
    for n in $(seq 10); do
      adb shell am force-stop "$app"; adb logcat -c
      adb shell monkey -p "$app" -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1
      for _ in $(seq 40); do words | grep -q 'Edit estimate' && break; sleep 1; done
      sleep 14
      adb shell am start -W -a android.intent.action.VIEW -d "'promptspend://estimate?$kind=$n'" "$app" > /dev/null
      sleep 8; [ "$kind" != later ] || sleep 4
      words > "$W/out/repeat/$kind-$n.xml"; adb exec-out screencap -p > "$W/out/repeat/$kind-$n.png"
      adb logcat -d > "$W/out/repeat/$kind-$n.logcat.txt"
      shown=no; grep -q 'This screen ran into a problem' "$W/out/repeat/$kind-$n.xml" && shown=yes
      top=$(grep -oE 'text="Estimate"[^>]*bounds="\[[0-9]+,[0-9]+\]' "$W/out/repeat/$kind-$n.xml" | head -1 | grep -oE '[0-9]+\]$' | tr -d ']')
      echo "REPEAT $kind $n: error screen $shown, heading at ${top:-none}, steps: $(grep -o 'planted: [a-z ]*' "$W/out/repeat/$kind-$n.logcat.txt" | sort | uniq -c | tr -s ' \n' ' ')"
      [ "$shown" = yes ] && got=$((got + 1))
    done
    echo "REPEAT $kind: error screen shown $got of 10"
    if [ "$kind" = plain ]; then [ "$got" = 0 ] || bad "$kind: error screen without an error"
    else [ "$got" = 10 ] || bad "$kind: error screen shown $got of 10"; fi
  done
}
for c in update second; do git -C "$W/$c" rev-parse HEAD > "$W/base-$c"; done
if [ "$platform" = ios ]; then # start the driver once; nothing is tested here
  printf 'appId: com.apple.Preferences\n---\n- launchApp\n- stopApp\n' > "$W/warm.yaml"
  for try in 1 2 3; do perl -e 'alarm 900; exec @ARGV' maestro test "$W/warm.yaml" > /dev/null 2>&1 && break; echo "driver not ready, try $try"; sleep 10; done
fi

for c in update second; do
  echo "##### $c, late"; plant "$c" late
  example='Customer support'; [ "$c" = update ] || example='Support chatbot' # renamed in #721
  if [ "$platform" = ios ]; then
    xcrun simctl uninstall booted "$app"; xcrun simctl install booted "$W/waits.app"
    fetch_first "$c-fetch"
  else adb shell pm clear "$app"; adb logcat -c; fi
  flow "$c-late-start" late-start.yaml -e EXAMPLE="$example"
  asks "$c-late-start"; [ "$platform" = android ] || on_update "$c-late-start"
  [ -n "$(running)" ] || bad "$c: the app was not open before the error"
  sleep 12 # past the first ten seconds, which belong to the update system
  boom 1; look "$c-late"
  if [ "$platform" = ios ]; then
    [ -z "$(running)" ] || bad "$c: the iPhone app stayed open after the error"
    flow "$c-late-restart" late-restart.yaml
    asks "$c-late-restart"; on_update "$c-late-restart"
    [ -n "$(running)" ] || bad "$c: the app did not open again"
    continue
  fi
  adb logcat -d > "$W/out/$c-late.logcat.txt"; grep -c 'planted late' "$W/out/$c-late.logcat.txt"
  if [ "$c" = update ]; then
    grep -q 'ran into a problem\|Edit estimate\|Live estimate' "$W/out/$c-late.xml" && bad 'before the fix something was on screen'
    [ -n "$(running)" ] || bad 'before the fix the app had closed'
  else
    grep -q 'This screen ran into a problem' "$W/out/$c-late.xml" || bad 'no error screen'
    # A second error while the error screen is up must not blank it.
    boom 2; look "$c-late-twice"
    grep -q 'This screen ran into a problem' "$W/out/$c-late-twice.xml" || bad 'second error blanked the error screen'
    flow "$c-late-try-again" late-try-again.yaml
    boom 3; look "$c-late-thrice"
    grep -q 'This screen ran into a problem' "$W/out/$c-late-thrice.xml" || bad 'no error screen the next time'
    flow "$c-late-restart" late-restart.yaml
    asks "$c-late-restart"; on_update "$c-late-restart"
    repeats
  fi
done
for c in update second; do
  echo "##### $c, early"; plant "$c" early
  if [ "$platform" = ios ]; then
    # The first opening waits for the update, runs it, and meets the error.
    xcrun simctl terminate booted "$app" 2> /dev/null; before=$(wc -l < "$LOG")
    xcrun simctl launch booted "$app"; closed=''
    for _ in $(seq 60); do
      sleep 2
      [ -n "$(running)" ] || { tail -n +"$((before + 1))" "$LOG" | grep -q '"/manifest"' && closed=yes && break; }
    done
    look "$c-early"; [ -n "$closed" ] || bad "$c: the app did not close"
    continue
  fi
  adb shell am force-stop "$app"; adb logcat -c
  adb shell monkey -p "$app" -c android.intent.category.LAUNCHER 1 > /dev/null
  for _ in $(seq 60); do sleep 2; adb logcat -d | grep -q 'could not recover from error' && break; done
  sleep 5; look "$c-early"; adb logcat -d > "$W/out/$c-early.logcat.txt"
  grep -q 'could not recover from error, crashing' "$W/out/$c-early.logcat.txt" || bad "$c: the update system did not see the early error"
  grep -A3 'FATAL EXCEPTION' "$W/out/$c-early.logcat.txt" | grep -q "$app\|planted early" || bad "$c: the app did not close"
done
[ -z "$failed" ] || { echo "failed:$failed"; exit 1; }
