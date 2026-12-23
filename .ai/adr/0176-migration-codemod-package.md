# 0176. A codemod package migrates user code between versions, with rules kept as data

- Status: Accepted (reconstructed from history)
- Date: 2026-12-07
- Evidence:
  - 7ecad1dc91 "DEV-3995: Add a migration codemod package for 17.x to 19.0 (#14275)" (2026-12-07)
  - 78cc877a61 "DEV-4350: Add the 16.x to 17.0 migration to the codemod (#14593)" (2026-12-08)
  - f97458865d "PRO-1452: Prepare the codemod for manifests below 17.0 (#14669)" (2026-12-15)
  - 63e4a1a8f1 "PRO-1449: Add codemod migrations from 14.x to 16.1 (#14696)" (2026-12-17)
  - PRs #14275, #14593, #14669, #14696

## Context

Each major release carried a migration guide that users apply by hand.

## Decision

A `codemod/` package with the CLI `handsontable-codemod migrate` rewrites user code. Rules are data files per version.

## How it works (as built then)

- Rules live in `versions/<semver>/`. The tool is built on jscodeshift 17.4.0. Runs are idempotent. 6,450 tests (pull request figure).
- Migrations at the time: 17 to 18.0 (106 rules), 18.0 to 18.1 (8), 18.1 to 19.0 (44), and a 20.0 draft. Later pull requests extend back to 14.x.
- The package has its own semver and a `codemod-release` skill. It is private and not on npm yet. It makes no network request.

## Alternatives considered

Not recorded in the history.

## Consequences

- Each breaking change should add a rule; the next record enforces this.
- Publishing is pending.

## Open questions / not recorded

- When it is published to npm is not recorded.
