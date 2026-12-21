# 0172. Accessibility findings are tracked in a ledger with root-cause clusters, and the weekly audit goes red only on new findings

- Status: Accepted (reconstructed from history)
- Date: 2026-11-05
- Evidence:
  - 822f627b23 "DEV-3678: Add the accessibility findings ledger and its cluster catalog (#14126)" (2026-11-05)
  - eec922f8bb "DEV-3977: Sort the untriaged accessibility findings into root-cause clusters (#14238)" (2026-11-12)
  - 399d1e1062 "DEV-4074: Keep a history of the accessibility findings and show fix progress per fix task (#14325)" (2026-11-18)
  - 3547817030 "DEV-4150: Turn the weekly accessibility audit red only on new findings (#14422)" (2026-11-30)
  - PRs #14126, #14238, #14325, #14422

## Context

The audit produces many findings. Reporting all of them each week hides the new ones.

## Decision

Findings are stored in a ledger and grouped into clusters by root cause. The weekly audit fails only for a finding not already in the ledger.

## How it works (as built then)

- `tests/a11y/issues.json` holds the findings and the cluster catalog. History is published as `test-health/a11y.json`, kept for 90 days (#14325).
- A row resolves only when the audit measures its absence.
- Fix progress is shown per fix task.

## Alternatives considered

Not recorded in the history.

## Consequences

- Known findings do not turn the audit red, so old debt can stay quiet. The weekly audit has an open point 6 in its own document; its content was not read for this record.
- Reuses the test-health site of the flake ledger.

## Open questions / not recorded

- Open point 6 of the audit document.
