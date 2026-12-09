#!/usr/bin/env bash
# Prints the "Merge into master" section of the RC Slack message: a warning when the
# checked-out release branch has conflicts with origin/master, nothing when it merges
# cleanly. `git merge-tree --write-tree` merges in memory: no ref, index, or file changes.
# Always exits 0, so it never fails the publish.
#
# Usage: release-merge-check.sh <release-branch>

branch="$1"
heading='*Merge into `master`*'

git fetch --quiet origin master || true

status=0
git merge-tree --write-tree --quiet origin/master HEAD || status=$?

case "$status" in
  0) ;;
  1) printf '%s\n%s' "$heading" ":warning: \`${branch}\` has conflicts with \`master\`. Resolve them before the stable release." ;;
  *) printf '%s\n%s' "$heading" ":grey_question: Merge check skipped (git exit ${status}). See the run log." ;;
esac
