# 0166. Visual differences are approved through an environment, not a label

- Status: Accepted (reconstructed from history)
- Date: 2026-09-16
- Evidence:
  - e0e97fa80e "DEV-2797: Make the visual captures deterministic (#13468)" (2026-09-15)
  - 9abafa8b18 "DEV-2797: Approve visual differences through an environment, not a label (#13470)" (2026-09-16)
  - PRs #13468, #13470

## Context

This replaces the approval model of the reg-suit change (2026-09-01), where a maintainer added the `visual-approved` label. The pull request reports that the label was used on 34 of 150 pull requests in four weeks, and that 29 of 38 red gates differed by only one or two items.

## Decision

A visual difference is approved by approving the `visual-approval` GitHub environment on the run. The label is gone. Captures were made deterministic in the preceding change, so that differences are rare.

## How it works (as built then)

- Approval applies to one run and fails closed. It works for fork and Dependabot pull requests.
- `visual-approval-rerun.yml` and `visual-cleanup.yml` were removed.
- Determinism work (#13468): `matchingThreshold` 0.1, a settle race, a 10 ms timer for the Filters focus, and a WebKit text-selection fix.

## Alternatives considered

Keeping the label: not recorded as weighed in the history beyond the usage figures above.

## Consequences

- A new push after approval needs a new approval, because it is per run.
- The visual tier gained a decision rule and a golden budget a week later (see that record).

## Open questions / not recorded

- Who may approve is a repository setting, not recorded in files.
