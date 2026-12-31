# 0169. Accessibility checks start with an axe scan in warn mode and a committed baseline, then go beyond axe

- Status: Accepted (reconstructed from history)
- Date: 2026-10-20
- Evidence:
  - 280eead19f "DEV-3474: Add the axe-core job in warn mode over the Playwright fixtures (#13917)" (2026-10-20)
  - 66c737f3ad "DEV-3578: Add the a11y checks evidence, reporter and keyboard walker (#14018)" (2026-11-02)
  - 44891a598d "DEV-3578: Add the accessibility-tree snapshot check beyond axe (#14021)" (2026-11-02)
  - f8e72f5568 "DEV-3581: Add the docs site accessibility scan (#14185)" (2026-11-09)
  - ac0dea33cf "DEV-3981: Read the license notices with the screen readers (#14258)" (2026-11-17)
  - e4fff353fe "DEV-4123: Run the short accessibility suite on pull requests, report-only (#14399)" (2026-11-23)
  - PRs #13917, #14018, #14021, #14185, #14258, #14399

## Context

The published conformance report claimed WCAG 2.2 A and AA, and no CI check backed the claim. The August roadmap, per the pull request, held that having a check beats waiting for a perfect setup.

## Decision

Add axe-core in warn mode, compare to a committed baseline, and extend with checks that axe cannot make.

## How it works (as built then)

- The scan covers 31 fixture pages in three themes, against WCAG 2.2 A and AA. Known findings sit in `tests/a11y/axe-baseline.json`. The `A11Y_MODE` switch moves from warn to block later.
- #14018 adds an evidence document, a reporter, and a keyboard walker. #14021 adds an accessibility-tree snapshot check.
- #14185 scans the docs site. #14258 reads license notices with screen readers.
- #14399 runs a short suite on pull requests, report-only. The full suite runs on a schedule.

## Alternatives considered

Waiting for a blocking setup: not chosen, per the roadmap quote above.

## Consequences

- No accessibility check blocks a merge in this period. The flip is not recorded as done.
- Findings feed the ledger record that follows.

## Open questions / not recorded

- When `A11Y_MODE` flips to block is not recorded.
