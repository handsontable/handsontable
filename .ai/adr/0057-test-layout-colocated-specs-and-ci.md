# 0057. Co-locate plugin specs with sources and run Jasmine, JSHint, and mobile specs in CI

- Status: Accepted (reconstructed from history)
- Date: 2015-07-17
- Evidence:
  - ff661b9d18 "Plugin tests were moved to their source directories" (2015-07-17; first contained in tag 0.16.1)
  - c550ac5aab "Divided the SpecRunner into desktop and mobile part #PLY-59" (2014-12-03)
  - 4864f90525 "Move performance test to performance-lab repo" (2015-04-13)
  - 3808772e18 (Travis configuration), bcb5165d74 (Node 0.12)
  - 5246ea9cf6 (`toBeAroundValue` matcher)
  - 58aa0a5f1e and e8a08767f4 (JSHint in the Gruntfile and the default task)
  - Earlier setup: 7b866d4ca4 (Travis, 2013-03-06), 5ce2b74627 (Sauce Labs, 2013-06-29)

## Context

Specs for the core lived in `test/jasmine`.
Plugins grew in number as they moved to ES6 (see the plugin class record) and each needed specs.

## Decision

Put each plugin's specs in a `test` folder beside its source.
Keep core specs, Walkontable specs, and mobile specs as separate Jasmine targets.
Run them with Grunt in PhantomJS on Travis.

## How it works (as built then)

- The 0.20.2 Gruntfile defines Jasmine targets for the Handsontable specs, the Walkontable specs (under `src/3rdparty/walkontable/test`), and the mobile specs.
- JSHint runs in the default Grunt task. `grunt-jscs` is present at 0.20.2.
- `toBeAroundValue` allows a tolerance for size checks that differ between local and CI environments. The commit message reason is not preserved beyond the subject.
- The performance test moved to a separate repository in April 2015.

## Alternatives considered

- Not recorded in the history.

## Consequences

- Plugin changes show specs in the same folder diff.
- Test infrastructure of this stack was replaced in a later period.

## Open questions / not recorded

- Why the specs were moved. Not recorded in the history.
- Whether Sauce Labs was still in use at the end of 2015. Not recorded here.
