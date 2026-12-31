# 0143. Keep the Jasmine and Puppeteer E2E suite, and make it parallel, isolated and theme-agnostic

- Status: Accepted (reconstructed from history)
- Date: 2026-04-01
- Evidence:
  - 3f4482232c "Add it.flaky() API for retrying flaky E2E tests" (2026-04-01)
  - d73c04072b "DEV-1438: Run E2E tests in parallel with isolated port, runner HTML, and bundle" (2026-04-20)
  - a6c223e4a3 "E2E data driven test cases" (2026-04-21)
  - 625c41b1b9 "DEV-1651: Unify --testPathPattern argument for unit and e2e tests" (2026-05-12)
  - 9ff3d30d9b "DEV-1668: Colocate E2E tests and rename shortcutContexts to shortcuts/contexts" (2026-05-13)
  - 1fc47d97d5 "E2e test sleep replacement" (2026-03-30)
  - #12245, #12384, #12313, #12551, #12564, #12161

## Context

The core library's E2E tests are Jasmine specs run in Puppeteer against a built bundle, once per theme. #12384 describes the problems this period fixed: several `npm run test:e2e --testPathPattern=<X>` runs shared one HTTP port (`8086`), one generated runner file and one Rspack output, so concurrent runs collided. #12313 says specs embedded theme-specific numbers, which broke whenever tokens or density changed.

## Decision

Improve the existing suite in place instead of replacing it:

- Retry known-flaky specs explicitly with `it.flaky()`.
- Give every run its own port, runner HTML and bundle.
- Derive layout geometry for assertions from theme tokens, in one helper.
- Replace fixed sleeps with frame-based waits.

A separate Playwright tier was added in July (see the record on test enforcement); this record covers the Jasmine suite only.

## How it works (as built then)

- `it.flaky` and `fit.flaky` (`handsontable/test/helpers/it-themes-extension.js`): up to three attempts; between attempts `#testContainer` is cleared and any Handsontable instance is destroyed; the description is prefixed `[flaky]`. The ESLint rule `handsontable/require-async-in-it` also applies to them.
- `test/scripts/run-puppeteer.mjs` tries port 8086 and moves up on `EADDRINUSE` (up to 100 attempts). The build computes `runId = sha1(testPathPattern + theme).slice(0, 8)`, and the Rspack output becomes `main.entry.<runId>.js` with one runner HTML per run (`.config/helper/run-id.js`).
- `handsontable/test/helpers/themeLayoutFromTokens.js` discovers themes from `src/themes/theme/index.js`, so a new theme needs few or no spec edits.
- `--testPathPattern` is the same argument for unit and E2E runs. E2E specs sit next to the source they test.

## Alternatives considered

- Not recorded in the history. A Playwright E2E tier appears later (2026-07-22), and the PR text says the Jasmine suite "migrates by attrition".

## Consequences

- Several E2E runs can execute on one machine without interfering.
- `it.flaky` can hide a real defect; the July test enforcement adds an ESLint rule `no-new-it-flaky`.

## Open questions / not recorded

- Which specs were chosen as flaky beyond the first one (the long-list autocomplete editor timing spec).
