#!/usr/bin/env bash
# Two checkouts: the store build's commit, and the commit the update comes from.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$W/key" "$W/cert" "$W/out"
git worktree add --detach "$W/phone" da4de9df1387b998cdbc0acf1d059cd4dc192a80
git worktree add --detach "$W/update" "$UPDATE_COMMIT"
(cd "$W/phone/apps/mobile" && npm ci --ignore-scripts)
(cd "$W/update/apps/mobile" && npm ci --ignore-scripts)
(cd "$W/update/updates" && npm ci --ignore-scripts)
# A key made here and thrown away with this machine.
(cd "$W/update/apps/mobile" && npx --no-install expo-updates codesigning:generate \
  --key-output-directory "$W/key" --certificate-output-directory "$W/cert" \
  --certificate-validity-duration-years 1 --certificate-common-name Rehearsal)
cp "$W/cert/certificate.pem" "$W/phone/apps/mobile/certs/certificate.pem"
cp "$W/cert/certificate.pem" "$W/update/apps/mobile/certs/certificate.pem"
node "$here/prepare-phone.mjs" "$W/phone/apps/mobile" "$W/update/apps/mobile"
# The real publish script, aimed at this machine instead of the live server.
aim() { # <checkout> <commit>
  cp "$here/wrangler.cjs" "$1/updates/node_modules/wrangler/bin/wrangler.js"
  sed -i.bak "s#https://updates.promptspend.dev#http://127.0.0.1:8787#" "$1/apps/mobile/scripts/lib/live-update.mjs"
  rm "$1/apps/mobile/scripts/lib/live-update.mjs.bak"
  grep -q "ORIGIN = 'http://127.0.0.1:8787'" "$1/apps/mobile/scripts/lib/live-update.mjs"
  git -C "$1" -c user.name=ci -c user.email=ci@localhost commit -qam rehearsal
  git -C "$1" diff --stat "$2" HEAD
}
aim "$W/update" "$UPDATE_COMMIT"
if [ "${PART:-first}" = second ]; then
  git worktree add --detach "$W/second" "$SECOND_COMMIT"
  (cd "$W/second/apps/mobile" && npm ci --ignore-scripts)
  (cd "$W/second/updates" && npm ci --ignore-scripts)
  # The script's own question, on the untouched commit: does it fit the store build?
  (cd "$W/second/apps/mobile" && node scripts/publish-update.mjs --check --not-on-main rehearsal) 2>&1 | tee "$W/out/check-second.txt"
  cp "$W/cert/certificate.pem" "$W/second/apps/mobile/certs/certificate.pem"
  aim "$W/second" "$SECOND_COMMIT"
fi
# No count and no error report may reach the live service.
echo '127.0.0.1 api.promptspend.dev updates.promptspend.dev' | sudo tee -a /etc/hosts
