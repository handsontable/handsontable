# 0174. Release candidates are cut by a manual run, not by every push

- Status: Accepted (reconstructed from history)
- Date: 2026-12-01
- Evidence:
  - 3b543d6c8e "DEV-4226: Cut release candidates from a manual run, not from every push (#14512)" (2026-12-01)
  - PR #14512

## Context

Every push to a `release/**` branch cut a release candidate. The pull request records that 19.0.0 reached rc12 this way.

## Decision

A release candidate is cut only when a person starts the release workflow and ticks `publish-rc`.

## How it works (as built then)

- A `publish-rc` checkbox on the manual run.
- A concurrency group prevents two runs from cutting at once.
- `rc-untested-commits.mjs` lists commits that no earlier candidate has covered.

## Alternatives considered

Not recorded in the history.

## Consequences

- Candidate numbers track decisions, not pushes.
- A person must remember to cut one after fixes land.

## Open questions / not recorded

- Whether the old automatic cut had a cost beyond the number of candidates is not recorded.
