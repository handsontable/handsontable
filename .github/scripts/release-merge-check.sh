#!/usr/bin/env bash
# Prints the "Merge into <target>" section of the RC Slack message: a warning when the
# checked-out release branch has conflicts with the branch the stable release merges
# into (master, or lts/<major>.x for an LTS patch), nothing when it merges cleanly. A
# conflict in pnpm-lock.yaml alone does not count: the stable-merge job resolves it.
# `git merge-tree --write-tree` merges in memory: no ref, index, or file changes. Always
# exits 0, so it never fails the publish.
#
# Usage: release-merge-check.sh <release-branch> [<target>, master by default]

branch="$1"
target="${2:-master}"
heading="*Merge into \`${target}\`*"

git fetch --quiet origin "$target" || true

status=0
output=$(git merge-tree --write-tree --name-only --no-messages "origin/${target}" HEAD) || status=$?

if [ "$status" = 1 ] && [ -z "$(printf '%s\n' "$output" | tail -n +2 | grep -v '^pnpm-lock.yaml$')" ]; then
  status=0
fi

case "$status" in
  0) ;;
  1) printf '%s\n%s' "$heading" ":warning: \`${branch}\` has conflicts with \`${target}\`. Resolve them before the stable release." ;;
  *) printf '%s\n%s' "$heading" ":grey_question: Merge check skipped (git exit ${status}). See the run log." ;;
esac
