# 0144. Measure performance in CI with Playwright CDP traces, scenarios and a golden baseline

- Status: Accepted (reconstructed from history)
- Date: 2026-04-07
- Evidence:
  - 3bad25ed60 "Handsontable (scrolling) performance comparison harness" (2026-04-07)
  - bc9fe3e705 "feat(PRO-1062): add CI performance measurement system with 7 scenarios" (2026-04-09)
  - b66db2e7e2 "DEV-1943: Add JS heap performance scenarios (load, scroll, sourceDataValidator)" (2026-06-25)
  - #12229, #12288, #12850

## Context

Performance work was frequent in this period (scrolling, cell meta, index mappers, filters, sorting; for example c228125e37, 950f502c96, 5e96fa46ce). #12229 states its purpose as how to "measure / compare performance between two Handsontable builds on the same machine".

## Decision

Replace a one-scenario prototype (a scroll-down test comparing two released versions) with a scenario system. Each scenario runs against the UMD bundle in a Chromium driven by Playwright, records a Chrome trace through the DevTools protocol, and categorizes the trace like the DevTools Performance panel. On `develop` the results become the "golden" baseline; on a pull request they are compared with it.

## How it works (as built then)

- Directory `performance-tests/`, with `trace-parser.mjs` (maps events to scripting, rendering, painting, loading, system and idle, as DevTools does) and fixtures that load the UMD build.
- Seven scenarios (#12288): scroll down, up, left and right, filtering, sorting and cell editing. Filtering and sorting use hook-to-hook timing.
- One warm-up run is discarded; three measured iterations are averaged. A coefficient of variation above 15% marks a scenario as unstable.
- On push to `develop` (`PERF_MODE=golden`), the snapshot goes to `gh-pages` under `performance-reports/develop/<timestamp>/` and `latest.json` is updated. On a pull request (`PERF_MODE=compare`), a sticky comment shows the deltas, with regression callouts above +5%, and an HTML report is published.
- #12850 added scenarios for JS heap use during load, scroll and source-data validation.

## Alternatives considered

- Not recorded in the history beyond the replaced prototype.

## Consequences

- Whether the comparison is a required check is not verified; the PR text describes a sticky comment and a report.
- In July the `develop` run became a stage of the `Develop` workflow and "sole gh-pages golden writer" (59d097ef7f).

## Open questions / not recorded

- How the +5% threshold was chosen. Not recorded in the history.
