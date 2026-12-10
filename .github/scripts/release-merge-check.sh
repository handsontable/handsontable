#!/usr/bin/env bash
# Prints the "Merge into master" section of the RC Slack message: a warning when the
# checked-out release branch has conflicts with origin/master, nothing when it merges
# cleanly. A conflict in pnpm-lock.yaml alone does not count: the stable-merge job
# resolves it. `git merge-tree --write-tree` merges in memory: no ref, index, or file
# changes. Always exits 0, so it never fails the publish.
#
# Usage: release-merge-check.sh <release-branch>

branch="$1"
heading='*Merge into `master`*'

git fetch --quiet origin master || true

status=0
output=$(git merge-tree --write-tree --name-only --no-messages origin/master HEAD) || status=$?

if [ "$status" = 1 ] && [ -z "$(printf '%s\n' "$output" | tail -n +2 | grep -v '^pnpm-lock.yaml$')" ]; then
  status=0
fi

case "$status" in
  0) ;;
  1) printf '%s\n%s' "$heading" ":warning: \`${branch}\` has conflicts with \`master\`. Resolve them before the stable release." ;;
  *) printf '%s\n%s' "$heading" ":grey_question: Merge check skipped (git exit ${status}). See the run log." ;;
esac
