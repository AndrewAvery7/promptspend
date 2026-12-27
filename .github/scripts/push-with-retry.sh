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
# work, stop; never force anything.
#
# A job may ask to be started over in that case instead of failing, by setting
# RESTART_WORKFLOW to its own workflow file (needs GH_TOKEN with actions: write
# and a boolean `restarted` input). On 2026-12-20 a pull request that corrected
# prices was merged in the last seconds of a pricing sync. Both had edited the
# catalog, so the sync's copy was out of date and only a fresh read could settle
# it. This queues that fresh run and cancels this one, so the run is recorded as
# superseded, not failed, and not succeeded either. Once only: a restarted run
# (RESTARTED=true) that conflicts again fails loudly.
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
    if [ -n "${RESTART_WORKFLOW:-}" ] && [ "${RESTARTED:-}" != "true" ]; then
      echo "::warning::Newer work on ${branch} changed the same files. Nothing was forced; starting a fresh run on top of it."
      gh workflow run "$RESTART_WORKFLOW" --ref "$branch" -f restarted=true
      gh run cancel "$GITHUB_RUN_ID"
      # The cancellation ends this step. If it never arrives, fail below rather
      # than let the job carry on as though it had published.
      sleep "${CANCEL_WAIT_SECONDS:-120}"
    fi
    echo "::error::This job's commit conflicts with newer work on ${branch}. Nothing was forced; rerun the workflow."
    exit 1
  fi
  sleep $((attempt * 5))
done

echo "::error::Push to ${branch} was still refused after ${attempts} attempts."
exit 1
