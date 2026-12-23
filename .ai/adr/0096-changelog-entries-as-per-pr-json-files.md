# 0096. Changelog entries are one JSON file per pull request

- Status: Accepted (reconstructed from history)
- Date: 2021-01-13
- Evidence:
  - abf4ec5a8a "New CHANGELOG.md workflow (#7448)" (2021-01-13)
  - #7448 "New CHANGELOG.md workflow"
  - Issue #7405
  - CHANGELOG 8.3.0: "Added a new workflow for managing and generating changelogs."

## Context

Before this change, contributors edited one shared `CHANGELOG.md`. Issue #7405 says this causes a merge conflict in nearly every pull request.

## Decision

Each pull request adds its own file under `.changelogs/`, named after the issue or PR number. A script merges these files into `CHANGELOG.md` at release time. A CI check fails any pull request that adds no entry.

## How it works (as built then)

- `.changelogs/*.json` holds fields such as the issue number, title, type, and affected packages.
- `.changelogs/README.md` documents the format.
- `bin/changelog` creates an entry interactively and generates the release section.
- `.github/scripts/check-changelog.js` and `.github/workflows/changelog.yml` run the check.
- Writing `[skip changelog]` in the pull request description disables the check.
- Later in this period the same files carry breaking-change flags that the release notes use (for example `6303-hooks.json`).

## Alternatives considered

Not recorded in the history. The issue states the problem and proposes the per-PR file design.

## Consequences

- No conflicts in `CHANGELOG.md` between feature branches.
- The wording of each entry is fixed at PR time, not at release time.
- The check adds a required step to every PR, including trivial ones, which the skip tag works around.

## Open questions / not recorded

- Why JSON was chosen over Markdown fragments. Not recorded in the history.
