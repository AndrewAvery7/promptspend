#!/usr/bin/env bash
# late-error.sh <android|ios>: what a person sees when the app's own code fails
# and nothing catches it: the first update ($W/update) and the update to be sent
# ($W/second). An iPhone closes the app, as it always did, and must open again
# with everything kept. Android should show the error screen. That it sometimes
# does not is a known limit of this update, so it is counted here and does not
# fail the run; what must hold is that closing and opening the app then always
# gives a working screen, on the same update, with the saved estimate unchanged.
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
  # The app's own setting for the alert service, which also takes error reports,
  # names this machine: server.mjs refuses each report and writes down that it came.
  # A fresh cache, so the address is not an old one.
  mkdir -p "$W/tmp-late"
  (cd "$W/$1/apps/mobile" && TMPDIR=$W/tmp-late EXPO_PUBLIC_ALERTS_API=http://127.0.0.1:8787 node scripts/publish-update.mjs --platform "$platform" --not-on-main rehearsal --message "$1 $2") || bad "publish $1 $2"
  grep -rlq '127.0.0.1:8787' "$FAKE_R2" || bad "$1 $2: the stand-in address is not in the update"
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
reports() { tail -n +"$(($1 + 1))" "$LOG" | grep -c '"alerts":"POST /v1/app-error"'; } # error reports that arrived since line $1
# The saved estimate as Home words it: name, model, use, day saved and cost.
# The first update words the row differently, so there only its button counts.
saved_row() { grep -oE 'content-desc="([^"]* a day[^"]*|More actions for [^"]*)"' "$1" | sort -u | tr '\n' ' '; }
# Words that are on Home and nowhere else, which the second update changed.
home_words() { [ "$1" = update ] && echo 'THE RECEIPTS BEHIND THE RATES' || echo 'Edit estimate'; }
cold_start() { # <checkout>: closes the app, opens it and waits for Home
  adb shell am force-stop "$app"; adb logcat -c
  adb shell monkey -p "$app" -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1
  for _ in $(seq 40); do words | grep -q "$(home_words "$1")" && return 0; sleep 1; done; return 1
}
# What a person does after a frozen or blank screen: close the app and open it.
# Twice, so that an app that fails each time it opens cannot pass.
recovers() { # <checkout> <name>
  local open mark file row ok=yes
  for open in 1 2; do
    mark=$(wc -l < "$LOG"); file="$W/out/repeat/$2-reopen-$open"
    cold_start "$1" || ok="no Home, opening $open"
    sleep 12; words > "$file.xml"; adb exec-out screencap -p > "$file.png"; adb logcat -d > "$file.logcat.txt"
    grep -q "$(home_words "$1")" "$file.xml" || ok="no working screen, opening $open"
    [ -n "$(running)" ] || ok="closed, opening $open"
    grep -A3 'FATAL EXCEPTION' "$file.logcat.txt" | grep -q "$app" && ok="crashed, opening $open"
    row=$(saved_row "$file.xml"); [ "$row" = "$kept" ] || ok="saved estimate differs, opening $open: $row"
    tail -n +"$((mark + 1))" "$LOG" | grep -q '"/manifest"' || ok="did not ask for updates, opening $open"
    tail -n +"$((mark + 1))" "$LOG" | grep '"/manifest"' | grep -q "\"running\":\"$published\"" || ok="not on the published update, opening $open"
  done
  recovery=$ok; [ "$ok" = yes ] && recovered=$((recovered + 1))
  if [ "$1" = second ] && [ "$ok" != yes ]; then bad "$2: after the error: $ok"; fi
}
# One pass does not say how often. Cold start, wait, open a link, many times on
# the same update: the error while the link's screen is still being drawn (plant),
# the error 4 seconds later with nothing being drawn (later), and no error
# (plain). React Native drops the drawing that is waiting when an error is
# thrown, so the first is the harder case. Android only.
repeats() { # <checkout> <plant> <later> <plain>
  local c=$1 kind n times name mark state got missed checked tap before after sent told published kept recovery recovered
  mkdir -p "$W/out/repeat"
  published=$(grep '"/manifest"' "$LOG" | grep '"running"' | tail -1 | grep -o '"said":"[^"]*"' | cut -d'"' -f4)
  cold_start "$c"; sleep 5; words > "$W/out/repeat/$c-kept.xml"; kept=$(saved_row "$W/out/repeat/$c-kept.xml")
  echo "REPEAT $c: update $published, saved: $kept"
  if [ "$c" = second ]; then [[ $kept = *' a day '*'$'*' a month'* ]] || bad "$c: no saved estimate to follow"; fi
  for kind in plant later plain; do
    case $kind in plant) times=$2 ;; later) times=$3 ;; *) times=$4 ;; esac
    got=0 missed=0 checked=0 recovered=0 told=0
    for n in $(seq "$times"); do
      name="$c-$kind-$n"; mark=$(wc -l < "$LOG")
      cold_start "$c" || bad "$name: no Home to start from"
      sleep 14
      adb shell am start -W -a android.intent.action.VIEW -d "'promptspend://estimate?$kind=$n'" "$app" > /dev/null
      sleep 8; [ "$kind" != later ] || sleep 4
      words > "$W/out/repeat/$name.xml"; adb exec-out screencap -p > "$W/out/repeat/$name.png"
      state=blank; grep -q 'Edit estimate\|Live estimate\|content-desc="Home"' "$W/out/repeat/$name.xml" && state='app screen'
      grep -q 'This screen ran into a problem' "$W/out/repeat/$name.xml" && state='error screen'
      [ -n "$(running)" ] || state=closed
      sent=$(reports "$mark"); [ "$sent" = 0 ] || told=$((told + 1))
      tap=''; recovery='not checked'
      if [ "$kind" != plain ]; then
        [ "$(grep -c '' < <(adb logcat -d | grep 'planted: throwing'))" -gt 0 ] || bad "$name: the error was never thrown"
        if [ "$state" != 'error screen' ]; then
          missed=$((missed + 1)); before=$(md5sum < "$W/out/repeat/$name.xml")
          adb shell input tap 540 2285; sleep 5; words > "$W/out/repeat/$name-tapped.xml"
          after=$(md5sum < "$W/out/repeat/$name-tapped.xml"); tap=', a tap on Compare changed nothing'; [ "$before" = "$after" ] || tap=', a tap on Compare changed the screen'
        fi
        adb logcat -d > "$W/out/repeat/$name.logcat.txt"
        # Every miss, and the first three that worked.
        if [ "$state" != 'error screen' ] || [ "$n" -le 3 ]; then checked=$((checked + 1)); recovers "$c" "$name"; fi
      fi
      [ "$state" = 'error screen' ] && got=$((got + 1))
      echo "REPEAT $name: $state$tap, error reports $sent, opens again: $recovery"
    done
    echo "TOTAL $c $kind: error screen $got of $times, missed $missed, report sent in $told, opened again well $recovered of $checked checked"
    if [ "$kind" = plain ] && [ "$got" != 0 ]; then bad "$c plain: error screen without an error"; fi
  done
}
for c in update second; do git -C "$W/$c" rev-parse HEAD > "$W/base-$c"; done
if [ "$platform" = ios ]; then # start the driver once; nothing is tested here
  printf 'appId: com.apple.Preferences\n---\n- launchApp\n- stopApp\n' > "$W/warm.yaml"
  for try in 1 2 3; do perl -e 'alarm 900; exec @ARGV' maestro test "$W/warm.yaml" > /dev/null 2>&1 && break; echo "driver not ready, try $try"; sleep 10; done
fi

for c in update second; do
  echo "##### $c, late"; plant "$c" late
  if [ "$platform" = ios ]; then
    xcrun simctl uninstall booted "$app"; xcrun simctl install booted "$W/waits.app"
    fetch_first "$c-fetch"
  else adb shell pm clear "$app"; adb logcat -c; fi
  if [ "$c" = second ]; then flow "$c-late-start" late-start.yaml -e EXAMPLE='Support chatbot'
  else # the first update's own screens: past the welcome, one estimate saved, opened again
    flow "$c-late-first-use" 1-store-first-use.yaml; flow "$c-late-start" launch-update.yaml -e SAVED=1
  fi
  asks "$c-late-start"; [ "$platform" = android ] || on_update "$c-late-start"
  [ -n "$(running)" ] || bad "$c: the app was not open before the error"
  sleep 12 # past the first ten seconds, which belong to the update system
  boom 1; look "$c-late"
  if [ "$platform" = ios ]; then
    [ -z "$(running)" ] || bad "$c: the iPhone app stayed open after the error"
    if [ "$c" = second ]; then flow "$c-late-restart" late-restart.yaml; else flow "$c-late-restart" launch-update.yaml -e SAVED=1; fi
    asks "$c-late-restart"; on_update "$c-late-restart"
    [ -n "$(running)" ] || bad "$c: the app did not open again"
    [ "$c" = second ] || continue
    for n in 2 3 4 5 6; do
      sleep 12; mark=$(wc -l < "$LOG"); boom "$n"; look "$c-late-$n"; closed=yes
      [ -z "$(running)" ] || { closed=no; bad "$c: the iPhone app stayed open after error $n"; }
      flow "$c-late-restart-$n" late-restart.yaml; on_update "$c-late-restart-$n"
      echo "REPEAT iPhone $n: closed $closed, open again '$(running)', error reports $(reports "$mark")"
      [ -n "$(running)" ] || bad "$c: the app did not open again after error $n"
    done
    continue
  fi
  adb logcat -d > "$W/out/$c-late.logcat.txt"; grep -c 'planted late' "$W/out/$c-late.logcat.txt"
  if [ "$c" = update ]; then
    grep -q 'ran into a problem\|Edit estimate\|Live estimate\|content-desc="Home"' "$W/out/$c-late.xml" && bad 'before the fix something was on screen'
    [ -n "$(running)" ] || bad 'before the fix the app had closed'
    repeats update 5 5 0
  elif ! grep -q 'This screen ran into a problem' "$W/out/$c-late.xml"; then
    echo 'MEASURED the first error showed no error screen'
    flow "$c-late-restart" late-restart.yaml
    asks "$c-late-restart"; on_update "$c-late-restart"
    repeats second 30 20 5
  else
    # A second error while the error screen is up must not blank it.
    boom 2; look "$c-late-twice"
    grep -q 'This screen ran into a problem' "$W/out/$c-late-twice.xml" || bad 'second error blanked the error screen'
    flow "$c-late-try-again" late-try-again.yaml
    boom 3; look "$c-late-thrice"
    grep -q 'This screen ran into a problem' "$W/out/$c-late-thrice.xml" || echo 'MEASURED the error after Try again showed no error screen'
    flow "$c-late-restart" late-restart.yaml
    asks "$c-late-restart"; on_update "$c-late-restart"
    repeats second 30 20 5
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
