# 0168. The breaking-change check is advisory and covers only removed public names and changed defaults

- Status: Accepted (reconstructed from history)
- Date: 2026-09-29
- Evidence:
  - e822364128 "DEV-3030: Add an advisory breaking-change check for pull requests (#13674)" (2026-09-29)
  - PR #13674

## Context

The team tried a general model prompt asking whether a pull request is breaking. Three calibration rounds, per the pull request, showed it did not work.

## Decision

The check looks for two things only: public names that a pull request removes, and changes to option defaults. It does not block.

## How it works (as built then)

- Standalone workflow `breaking-check.yml`.
- For names removed from the diff, `git grep` confirms they no longer exist. A yes/no question per name then goes to a model, with a threshold of 0.04.
- Changes to `metaSchema` defaults are detected without a model.
- Reported results: 47 of 48 injected breaks flagged, 0 of 15 controls flagged, 14 of 250 ordinary pull requests flagged, 5 of 9 real removals found.

## Alternatives considered

The general "is this breaking?" gate: tried and dropped after calibration.

## Consequences

- Four of nine real removals were missed (pull request figure).
- Later records add a blocking rule on what a breaking pull request must carry (the codemod rule).

## Open questions / not recorded

- Why the threshold is 0.04 beyond calibration is not recorded.
