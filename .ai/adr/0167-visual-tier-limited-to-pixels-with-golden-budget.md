# 0167. The visual tier is limited to pixel questions and has a golden budget

- Status: Accepted (reconstructed from history)
- Date: 2026-09-22
- Evidence:
  - 2cef23d3b8 "DEV-2986: Add the visual decision rule and the visual tier's enforcement map (#13581)" (2026-09-22)
  - bdb19d0d45 "DEV-2990: Add the golden budget and the growth marker that opens it (#13618)" (2026-09-23)
  - 1430b33d14 "DEV-2991: Add the visual compare record, quarantine, and nightly stability run (#13630)" (2026-09-24)
  - PRs #13581, #13618, #13630

## Context

The suite grew from 1,646 to 1,676 goldens in nine days (pull request figure). Each golden is a screenshot that must be reviewed and kept stable.

## Decision

A behavior goes to a visual test only if the question is how it looks in pixels. Everything else is a functional test. The number of goldens is capped.

## How it works (as built then)

- #13581 adds the decision rule and an enforcement map for the tier.
- `visual-tests/visual-budget.json` holds per-prefix ceilings. One spec may add at most 4 goldens.
- A pull request that grows the budget states `[visual budget: N – reason]`.
- #13630 adds a compare record, a quarantine for the visual tier, and a nightly stability run.

## Alternatives considered

Not recorded in the history.

## Consequences

- Inferred from the rule: authors must justify a new golden.
- Growth is a visible, reasoned act.

## Open questions / not recorded

- How the ceilings per prefix were set is not recorded.
