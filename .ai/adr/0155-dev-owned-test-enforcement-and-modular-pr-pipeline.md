# 0155. Enforce developer-owned tests in CI and split the PR pipeline into reusable workflows

- Status: Accepted (reconstructed from history)
- Date: 2026-07-22
- Evidence:
  - 8693f34e8b "DEV-2055: Dev-owned test enforcement + one PR pipeline (#13065)" (2026-07-22)
  - 34fcf8d49a "DEV-2057: a pipeline-only PR should not run the library test matrix, lint, or scans (#13110)" (2026-07-27)
  - #13065
  - Deferred item: DEV-2059 (warn-to-block switch), named in the PR

## Context

#13065 sets out that tests are owned by the developer who changes the source, and that the repository had no mechanism to check this. It also describes CI as a set of workflows that had grown separately. The history does not give a measured incident that triggered the change. Not recorded in the history.

## Decision

Add automatic checks that a source change comes with a test change, and that existing tests were not weakened. Run them, together with the existing checks, from one orchestrating workflow made of reusable parts. Start in a warn mode and defer the switch to blocking.

## How it works (as built then)

- Presence gate: a PR that changes source must change a test. A `Refactor-only:` commit trailer is the escape hatch.
- Test-weakening detector: flags removed assertions, new skips and similar edits in test files.
- Changed-line coverage floor: report-only, at 80 percent.
- StrykerJS mutation testing: opt in.
- Two skills, `test-writing-discipline` and `handsontable-playwright-e2e`, mirrored to Cursor rules, tell agents how to write tests.
- Five custom ESLint rules, among them `no-new-it-flaky`, which reports newly added flaky-prone `it` patterns.
- Local enforcement: lefthook git hooks, plus Claude Code PostToolUse and Stop hooks, with a content-keyed cache of green runs.
- Pipeline: `test.yml` is an orchestrator of about 185 lines that calls 14 reusable workflows and 6 composite actions as a tiered DAG. A nightly `code-quality-baseline.yml` records the baseline.
- New Playwright E2E tier in `tests/`, with page objects and a theme project matrix. The PR says the Jasmine suite migrates "by attrition", not in one step.
- A follow-up (34fcf8d49a) keeps pipeline-only PRs from running the library matrix, lint, and scans.

## Alternatives considered

- Blocking from the first day: not chosen. The checks start in warn mode and the PR names DEV-2059 as the work that flips them to blocking.
- Rewriting the Jasmine suite at once: not chosen, per the "by attrition" statement.

## Consequences

- Two E2E suites exist side by side until the Jasmine one shrinks.
- Because enforcement is warn-only in this period, the gates do not yet stop a merge. Whether they were later switched to blocking is Not recorded in this period's history.
- Agents and contributors get the same rules locally and in CI.

## Open questions / not recorded

- The threshold choices (80 percent) and their basis. Not recorded in the history.
- Whether the mutation tier was ever made default. Not recorded in the history.
