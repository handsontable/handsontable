# 0079. Run end-to-end and Walkontable tests in headless Chrome through Puppeteer

- Status: Accepted (reconstructed from history)
- Date: 2018-04-09
- Evidence:
  - 5a2f458783 "Migration to puppeteer" (2018-04-09)
  - 0bdeb77193 "Migration to puppeteer (#54)" (2018-04-09; the same change in the Pro repository)
  - #4925 "CI Tests stable issues"
  - Release notes 3.0.0: "Fixed some issues with the CI stability. (#4925)"
  - 3feec260d0 "Upgrade Jest testing framework (#5564)" (2018-11-07, for the unit-test side)

## Context

Issue #4925 states the problem: the tests "are not very stable they occasionally return fails without no reason", most visibly on Travis CI. It proposes moving from PhantomJS to Chrome headless through Puppeteer.

## Decision

Replace PhantomJS and the Grunt runner with a Node script that opens the test page in headless Chrome through Puppeteer. Keep Jasmine as the specification framework; only the runner changes. Unit tests stay in Jest.

## How it works (as built then)

- `test/scripts/run-puppeteer.js` (90 lines) opens a test runner page (`test/E2ERunner.html`) and reports results.
- `test/helpers/jasmine-bridge-reporter.js` (same file in the Walkontable test helpers) forwards Jasmine results from the page to the Node process. `test/lib/phantom-reporter.js` and `Gruntfile.js` are deleted.
- Specs are bundled by webpack into the page (the `test:e2e.dump` scripts seen in `package.json` a year later) and run by `npm run test:e2e.puppeteer`.
- The commit message says it "stabilizes the tests by adjusting necessary timeouts"; several specs (autocomplete, dropdown, text editor, validators, `Core_validate`) change their waits.
- Three environments are covered by the same runner: Handsontable e2e, Walkontable (`.config/test-walkontable.js`), and production-bundle tests.

## Alternatives considered

Issue #4925 names only Puppeteer. Other runners are not recorded in the history.

## Consequences

- Test instability continued to be a recurring theme. Later commits adjust specs for stability: `3233c26888` "Feature/fix unstable contextmenu tests (#5562)" (2018-11-05), `5029db6d92` "Improved E2E tests stability in browsers (#7321)" (2020-10-19).
- Inference: tests run only in Chrome by default. Commit `deba468abd` "Fixed tests for browsers other than Chrome (#6447)" (2019-11-12) shows that other browsers were run separately.
- Puppeteer had to be upgraded for security audit alerts (`c61681b71c`, 2019-10-28).

## Open questions / not recorded

- Whether other browsers were evaluated in 2018.
- How much the failure rate fell. The history has no measurement.
