# 0082. Merge Handsontable Pro into the main package and publish one Handsontable

- Status: Accepted (reconstructed from history)
- Date: 2018-11-27
- Evidence:
  - 6e2700e2f2 "Merge fixedRowsBottom into Handsontable CE (#5435)" (2018-10-02)
  - 0323b71e94 "Merge Handsontable Pro features to Handsontable" (2018-11-27)
  - 1abbb9afb5 "Merge Handsontable Pro features to Handsontable (#5620)" (2018-12-06)
  - e0ec9d8cc1 "Revert \"Merge Handsontable Pro features to Handsontable (#5620)\"" (2018-12-06)
  - cd0b3af0bb "Handsontable one (#5802)" (2019-02-20)
  - #5802 "Handsontable one"; #5404 "Move bottom overlay code from PRO to CE"
  - Release notes 6.1.0 and 7.0.0

## Context

Until 2018 the project had two repositories and two npm packages with the same version number: the community edition (CE) and a private Pro repository with paid plugins. Each release note ends with a line such as "The corresponding Handsontable Pro version is 3.0.0". Issue #5404 started the move of Pro code to CE with the words "This will help a lot with future Walkontable refactor". It moved the bottom overlay (`fixedRowsBottom`), released in 6.1.0.

## Decision

Copy all Pro plugins into this repository and publish one package, `handsontable`. The first attempt (27 November) built and published two modules from one repository. It was merged on 6 December and reverted the same day. The version that stayed, "Handsontable one" (20 February 2019), has one package. Release 7.0.0 states: "Starting with version 7.0.0, there is only one Handsontable, as Handsontable Pro has been merged with Handsontable Community Edition."

## How it works (as built then)

- Pro plugins (`bindRowsWithHeaders`, `collapsibleColumns`, `columnSummary`, `dropdownMenu`, `exportFile`, `filters`, `formulas`, `ganttChart`, `headerTooltips`, `hiddenColumns`, `hiddenRows`, `multiColumnSorting`, `nestedHeaders`, `nestedRows`, `trimRows`) are registered in `src/plugins/index.js` next to the community plugins. Comments in that file fix initialization order for `MultiColumnSorting` before `Filters`, and `HiddenColumns` after `NestedHeaders`.
- The `build-ce:*` and `release:ce` scripts, `.config/release-templates/`, `licenses/CE` and `licenses/Pro`, and the `test:e2e-ce` run are removed. `npm run release` runs one build and `npm publish`.
- The `HOT_PACKAGE_TYPE` environment checks in `src/core.js` are removed, so the license-key check runs for every root instance.
- Bower support is dropped (`.bowerrc` and `bower.json` removed in the first attempt). From the first attempt: `moment`, `pikaday`, and similar `dist/` dependencies are no longer published to npm; the TypeScript definition is the same for both and exports `Handsontable` as default.

## Alternatives considered

The two-package release of the first attempt was tried and replaced. The history does not say why it was reverted on the day it was merged. Not recorded in the history.

## Consequences

- The license text had to change at the same time; see the licensing record dated 2019-02-20.
- Every feature became part of one bundle, which later records (a pre-release branch, deprecations, a removed plugin) rely on.
- The commit that finally landed (cd0b3af0bb) removes `"private": true` from `package.json`.

## Open questions / not recorded

- Why the first merge was reverted on 2018-12-06 and re-done in February.
- The business reasons for merging. The commits and release notes state the change and not the reasons.
