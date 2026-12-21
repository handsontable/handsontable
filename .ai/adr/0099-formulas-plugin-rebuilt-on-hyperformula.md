# 0099. The Formulas plugin is rebuilt on HyperFormula

- Status: Accepted (reconstructed from history)
- Date: 2021-05-25
- Evidence:
  - 04edde9cd3 "HyperFormula plugin - 2021 version (#7648)" (2021-05-25)
  - 30be6b8892 "Upgrade HyperFormula to 1.1.0 (#8669)" (2021-09-16)
  - c13a1caedc "Filter cells with formulas using values not source (#5455) (#9159)" (2022-02-01)
  - a6c60b296b "Bump HyperFormula to 2.0.0. (#9413)" (2022-04-22)
  - #7648, epic #6466, earlier attempt #6512
  - CHANGELOG 9.0.0 and 10.0.0 (breaking changes)

## Context

The previous Formulas plugin used the `hot-formula-parser` library and its own alter manager. It supported a limited function set and did not feed computed values to other plugins.
Epic #6466 calls for a "completely new formula plugin". Its goals include filters and search that use computed values, support for `trimRows` and `nestedRows`, and named expressions instead of variables.

## Decision

Replace the old implementation with a plugin built on HyperFormula, the calculation engine from the same organization. Handsontable no longer bundles a parser.

## How it works (as built then)

- The user passes the engine class: `formulas: { engine: HyperFormula }`. HyperFormula is not bundled in Handsontable.
- Instances can share one engine. Each instance maps to a sheet, and sharing is opt-in.
- New hooks report engine events: `afterNamedExpressionAdded`, `afterNamedExpressionRemoved`, `afterSheetAdded`, `afterSheetRemoved`, `afterSheetRenamed`, `afterFormulasValuesUpdate`.
- The plugin supplies a built-in license key string for the engine.
- Autofill hook signatures changed, and `beforeAutofillInsidePopulate` was deprecated.
- Removed: `dist/hot-formula-parser/`, `alterManager.js`, and the old function tests.

## Alternatives considered

Not recorded in the history. Pull request #6512 is an earlier attempt at the same change; its content was not used here.

## Consequences

- The migration guide 8.4 to 9.0 lists a method table and the replacement of variables by named expressions.
- The plugin tracks HyperFormula versions: 1.1.0 (10.0 breaking), 2.0.0 (2022-04). Each bump is a coordinated change.
- Filtering uses computed values (2022-02).
- Hooks `afterColumnSequenceChange` and `afterRowSequenceChange` were later wired to keep the engine in sync (2023-04).

## Open questions / not recorded

- Why HyperFormula was chosen over improving the old parser. Not recorded in the history.
