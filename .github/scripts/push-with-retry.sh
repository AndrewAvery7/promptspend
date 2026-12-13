#!/usr/bin/env bash
# Push the bot's commit, and survive main moving underneath it.
#
# A scheduled job (the pricing sync, the mobile checks) can take several
# minutes. If a pull request is merged in that window, a plain `git push` is
# refused ("fetch first") and the whole run fails even though its work was
# fine: that happened to the pricing sync on 2026-10-29 and 2026-12-12, both
# times seconds after a merge, and both times a rerun minutes later succeeded.
#
# So: on a refused push, replay this commit on top of the newer main and try
# again, up to three times. If the replay genuinely conflicts with the newer
# work, stop and fail exactly as before; never force anything.
#
# Usage: push-with-retry.sh [branch]   (defaults to the current branch)
set -euo pipefail

branch="${1:-$(git rev-parse --abbrev-ref HEAD)}"
attempts=3

for attempt in $(seq 1 "$attempts"); do
  if git push origin "HEAD:${branch}"; then
    exit 0
  fi
  if [ "$attempt" -eq "$attempts" ]; then
    break
  fi
  echo "Push refused (attempt ${attempt} of ${attempts}): ${branch} moved while this job ran. Replaying this commit on top and trying again."
  git fetch origin "$branch"
  if ! git rebase "origin/${branch}"; then
    git rebase --abort || true
    echo "::error::This job's commit conflicts with newer work on ${branch}. Nothing was forced; rerun the workflow."
    exit 1
  fi
  sleep $((attempt * 5))
done

echo "::error::Push to ${branch} was still refused after ${attempts} attempts."
exit 1
