# 0041. Release through Git-Flow release branches with a committed dist folder

- Status: Accepted (reconstructed from history)
- Date: 2014-01-12
- Evidence:
  - b6b854d23d "Merge branch 'release/v0.10.1'" (earliest release merge in this period)
  - f4e559f2db (2014-05-30; CONTRIBUTING "Team rules" Git-Flow note)
  - 7b1ac04dbe "0.15.0" (example of a release commit named by version)
  - 99884a0faa "moved to https://github.com/warpech/jquery-handsontable/releases" (2014-07-03; changelog moved to GitHub releases)
  - Tags 0.10.1 to 0.20.2 (v-prefixed up to 0.10.5, then plain; first beta tag 0.11.0-beta1)

## Context

The first-parent line of `develop` in 2014 and 2015 is about 60 commits long, almost all of them release merges.
Feature work arrives through merged branches.

## Decision

Use Git-Flow: feature branches into `develop`, release branches named `release/<version>`, and one tag per release.
Keep the built files in `dist/` under version control.

## How it works (as built then)

- A release commit, named only by the version, bumps `bower.json`, `package.json`, and `handsontable.jquery.json`, and rebuilds `dist/*`.
- Tag names changed from `v0.10.x` to `0.11.0-beta1` and plain versions after that.
- CONTRIBUTING says not to edit `dist/` and to add Jasmine tests.
- From July 2014 `CHANGELOG.md` points to GitHub releases instead of listing entries.
- Release branches in the period include `release/v0.10.1`, `release/0.11-beta1`, and `release/0.20.2`.

## Alternatives considered

- Not recorded in the history. The Git-Flow note in CONTRIBUTING is the only stated rule.

## Consequences

- Every release adds a large diff of built files to history.
- Contributors work against `develop`, not `master`. Inferred from the branch layout.
- The changelog text of this period is outside the repository.

## Open questions / not recorded

- Why Git-Flow and committed `dist/`. Not recorded in the history.
- Who decides when a release branch is cut. Not recorded.
