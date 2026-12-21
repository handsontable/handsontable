# 0104. Data can be replaced without resetting the instance state

- Status: Accepted (reconstructed from history)
- Date: 2021-12-01
- Evidence:
  - 54b788074c "Implement the `updateData` and `setData` methods alongside `loadData`. (#8972)" (2021-12-01)
  - 6aef8be70c "Make `updateSettings` utilize `updateData`. (#9121)" (2022-01-20)
  - 36db844108 "Make the plugins' `updatePlugin` method get called only when the updated settings contain the plugin config keys. (#9025)" (2022-01-21)
  - acbe414055 "Make the Formulas plugin react to `updateData` calls. (#10073)" (2022-11-15)
  - #8972, #9121, #9025, issues #7263, #9021
  - CHANGELOG 11.1.0 and 12.0.0 (breaking changes); migration guide 11.1 to 12.0, steps 1–2

## Context

`loadData` resets internal states such as selection, sorting, and filtering, and `updateSettings({ data })` called it. Issue #7263 describes this as a problem for wrappers: a data prop change reset the grid.

## Decision

Add `updateData`, which replaces data and keeps state, and `setData`, which is the explicit replace. Keep `loadData` as a backward-compatible alias. Then make `updateSettings` use `updateData`.

## How it works (as built then)

- The implementation moved `replaceData` into its own file in the data map.
- `updateSettings({ data })` stopped resetting state in 12.0.0 (#9121). This is the breaking step.
- `updatePlugin` now runs only when the settings object contains keys of that plugin (#9025). Before, each `updateSettings` call updated every plugin.
- The Formulas plugin reacts to `updateData` (2022-11).

## Alternatives considered

Not recorded in the history.

## Consequences

- Wrappers can pass data changes without losing selection or sorting.
- Code that relied on `updateSettings` resetting state must call `loadData` or `setData`. The migration guide covers it.
- The split into two commits shows an incremental rollout: the API first (11.1.0), the breaking behavior at the next major version. Inferred from the order of commits.

## Open questions / not recorded

- Why `setData` was added next to `loadData` and not instead of it. Not recorded in the history.
