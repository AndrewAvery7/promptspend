#!/usr/bin/env bash
# Reuse a rolling issue, like the catalog freshness monitor. The workflow also fails.
set -euo pipefail
title='API catalog parity alert'
body=$(cat <<EOF
The public pricing API did not match the expected published catalog after bounded propagation retries. A catalog version, required model limit, or public request was missing, stale or mismatched.

See the failing verification details in ${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}. Compare https://promptspend.com/data/pricing.json with https://promptspend.dev/v1/models and inspect the API Worker catalog cache.

This alert is reused for subsequent parity failures.
EOF
)
existing=$(gh issue list --state open --search "$title in:title" --json number --jq '.[0].number // empty')
if [ -n "$existing" ]; then
  gh issue comment "$existing" --body "$body"
else
  gh issue create --title "$title" --body "$body" --label pricing >/dev/null
fi
