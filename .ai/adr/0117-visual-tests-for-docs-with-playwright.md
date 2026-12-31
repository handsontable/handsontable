# 0117. Add visual regression tests for the documentation and the example apps with Playwright

- Status: Accepted (reconstructed from history)
- Date: 2024-03-22
- Evidence:
  - 0f2b3cd743 "1744 visual tests maintenance (#10780)" (2024-02-14)
  - ab83aa2522 "1794 visual test documentation pages in playwright - part 1 (#10862)" (2024-03-22)
  - 4e657a0550 "1794 visual test documentation gh workflow (#10869)" (2024-03-27)
  - c6554134d1 "1812 create e2e examples and scenarios for visual tests (#10885)" (2024-04-03)
  - 1504a905df "1857 create example e2e tests to cover page with two tables (#10930)" (2024-04-22)
  - 9d3814dce0 "Stabilizes the visual tests (#11379)" (2025-01-16); cc632caa2a "Stabilize visual tests (#11448)" (2025-02-19)
  - 178bfc106d "Add visual tests for themes (#11293)" (2024-12-06)
  - a1e55b6fef "Add `@handsontable/angular-wrapper` to visual tests. (#11678)" (2025-06-17)
  - #10862, #10869, #10885, #10780 (all marked `[skip changelog]`)

## Context

A `visual-tests/` project and an Argos CI upload already existed before 2024 (for example c88655105d, "Upgrade argos-ci to the latest version", 2023-11-30). They covered the grid in the example apps. The documentation pages had no visual check.

## Decision

Extend visual testing with Playwright in two directions: screenshots of the documentation pages, and scripted end-to-end scenarios against the example apps in `examples/next/visual-tests`. Run both from GitHub Actions.

## How it works (as built then)

- `docs/playwright.config.ts`, `docs/tests/paths.js` (the list of pages) and `docs/tests/visualDocs.spec.ts` take a screenshot of each documentation path.
- `.github/workflows/docs-visual-tests.yml` runs on demand. The #10869 description says the workflow can regenerate the "golden images", which are stored in the GitHub cache and reused by later runs. Test results are job artifacts. The tests can target `https://dev.handsontable.com/docs` and other base URLs.
- #10885 replaced a custom test function with a Playwright fixture, so tests can be debugged in VS Code and grouped with `test.describe`. It added route handling to `examples/next/visual-tests`, so one example app can host several scenarios.
- Later additions use the same machinery: tests per theme (#11293, December 2024) and the new Angular wrapper (#11678).

## Alternatives considered

Not recorded in the history. #10780 says Playwright was updated "to make sure we are running on the latest browser" and "to simplify local visual tests setup".

## Consequences

- Screenshots depend on a stored baseline. Several later commits are named "Stabilize visual tests" (9d3814dce0 and cc632caa2a, both early 2025), which shows flaky baselines were a recurring cost. Inferred from the commit subjects.
- Every new framework wrapper and theme needed its own visual test entries.

## Open questions / not recorded

- Why the docs got their own Playwright project instead of using the existing Argos flow. Not recorded in the history.
