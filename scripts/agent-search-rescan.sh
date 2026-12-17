#!/usr/bin/env bash
# Every-two-weeks rescan of the promptspend.com "Search for Agents" index
# (Cloudflare AI Search). Run by .github/workflows/agent-search-rescan.yml.
#
# Why this exists: Cloudflare's own schedule rescans the whole site every
# 24 hours at most, and each full rescan re-embeds ~500 pages (~2.5M ingestion
# tokens). Daily that came to ~$45-60 a month once the 5M free tokens ran out.
# On 2026-12-16 Andrew paused Cloudflare's schedule in the dashboard; on
# 2026-12-17 he chose a rescan every two weeks. Cloudflare has no such
# interval, so this script starts the rescan itself.
#
# What it does, in order:
#   1. Reads the instance. If Cloudflare's own schedule is no longer paused,
#      it fails (red run, GitHub emails) so a human re-pauses it in the
#      dashboard: the instance update API replaces the whole configuration,
#      so this script deliberately never writes it.
#   2. Finds the last job that really ran (jobs Cloudflare cut off because the
#      instance is paused end in seconds with "autorag_has_been_paused" and
#      do not count). Fewer than MIN_DAYS days ago: not due, exit green.
#   3. Starts one sync job, unless one is still running.
#   4. Checks the public search endpoint still answers.
#
# It only reads promptspend.com; it never changes the website.
#
# Env: CF_ACCOUNT_ID, CF_AI_SEARCH_TOKEN (AI Search:Edit + AI Search:Run).
# FORCE=1 starts a rescan whatever the date. DRY_RUN=1 decides but does not
# start one. FIXTURE_DIR=<dir> reads instance.json/jobs.json from disk instead
# of the API (used by the local test).
set -euo pipefail

INSTANCE="${INSTANCE:-search-for-agents-bd7d914bf6c18664f29074ea15b693bc}"
NAMESPACE="${NAMESPACE:-default}"
MIN_DAYS="${MIN_DAYS:-12}"
SEARCH_URL="${SEARCH_URL:-https://promptspend.com/.well-known/search?q=claude%20price}"
NOW="${NOW:-$(date -u +%s)}"

# field JSON EXPR: evaluates a JavaScript expression over the parsed JSON (as d).
# Node is used instead of jq so the same script runs on the GitHub runner and
# on a Windows machine's Git Bash.
field() {
  node -e 'const d = JSON.parse(process.argv[1]); const v = new Function("d", "return (" + process.argv[2] + ")")(d); console.log(v == null ? "" : v);' "$1" "$2"
}

api() { # api METHOD PATH-SUFFIX
  local method="$1" suffix="$2"
  if [ -n "${FIXTURE_DIR:-}" ]; then
    case "$method $suffix" in
      "GET ") cat "$FIXTURE_DIR/instance.json" ;;
      "GET /jobs"*) cat "$FIXTURE_DIR/jobs.json" ;;
      "POST /jobs") echo '{"success":true,"result":{"id":"fixture-job"}}' ;;
    esac
    return
  fi
  curl -sS --fail-with-body -X "$method" \
    -H "Authorization: Bearer ${CF_AI_SEARCH_TOKEN}" \
    "https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai-search/namespaces/${NAMESPACE}/instances/${INSTANCE}${suffix}"
}

if [ -z "${FIXTURE_DIR:-}" ]; then
  if [ -z "${CF_AI_SEARCH_TOKEN:-}" ] || [ -z "${CF_ACCOUNT_ID:-}" ]; then
    echo "::error::Missing CLOUDFLARE_AI_SEARCH_TOKEN (or CLOUDFLARE_ACCOUNT_ID). Create a Cloudflare API token with Account > AI Search:Edit and AI Search:Run, and save it as the repository secret CLOUDFLARE_AI_SEARCH_TOKEN."
    exit 1
  fi
fi

instance="$(api GET "")"
paused="$(field "$instance" 'd.result.paused')"
status="$(field "$instance" 'd.result.status')"
echo "Instance: paused=$paused status=$status"
if [ "$paused" != "true" ]; then
  echo "::error::Cloudflare's own daily rescan is running again (paused=$paused, status=$status). Open the instance's Jobs page in the Cloudflare dashboard and click Pause; this script never changes the instance's settings."
  exit 1
fi

jobs="$(api GET "/jobs?per_page=20")"
running="$(field "$jobs" 'd.result.filter((j) => j.ended_at == null).length')"
last_real="$(field "$jobs" 'd.result.filter((j) => j.end_reason !== "autorag_has_been_paused").map((j) => j.started_at).sort().pop()')"

if [ "$running" != "0" ]; then
  echo "A rescan is already running; not starting another."
  START=0
elif [ "${FORCE:-0}" = "1" ]; then
  echo "FORCE=1: starting a rescan regardless of the last one (${last_real:-none})."
  START=1
elif [ -z "$last_real" ]; then
  echo "No earlier rescan found: starting one."
  START=1
else
  last_epoch="$(date -u -d "${last_real} UTC" +%s)"
  age_days=$(( (NOW - last_epoch) / 86400 ))
  if [ "$age_days" -lt "$MIN_DAYS" ]; then
    echo "Not due: the last full rescan started ${last_real} UTC (${age_days} days ago; due after ${MIN_DAYS})."
    START=0
  else
    echo "Due: the last full rescan started ${last_real} UTC (${age_days} days ago)."
    START=1
  fi
fi

if [ "$START" = "1" ]; then
  if [ "${DRY_RUN:-0}" = "1" ]; then
    echo "DRY_RUN=1: would start a rescan now."
  else
    created="$(api POST "/jobs")"
    echo "Started rescan job $(field "$created" 'd.result && d.result.id')."
  fi
fi

if [ -z "${FIXTURE_DIR:-}" ]; then
  code="$(curl -sS -o /dev/null -w '%{http_code}' "$SEARCH_URL")"
  echo "Search endpoint answered HTTP $code."
  if [ "$code" != "200" ]; then
    echo "::error::promptspend.com/.well-known/search answered $code instead of 200."
    exit 1
  fi
fi
