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
else
  [ -d "$FAKE_R2/releases" ] || publish --not-on-main rehearsal --message rehearsal
fi
[ -z "$failed" ] || { echo "failed:$failed"; exit 1; }
