# 0035. Add an observeChanges plugin that re-renders on data mutations

- Status: Accepted (reconstructed from history)
- Date: 2013-05-28
- Evidence:
  - b5b46aeeb2 "feature: initial release of `observeChanges` option" (2013-05-28)
  - 6d6024512b "Moved jsonpatch code to separate file." (2013-08-06)
  - 7873f36aa6 "From now on, observeChanges plugin won't call redner() method when changes were made using HOT data manipulation methods." (2013-08-12)
  - dd194e6213 "ObserveChanges will now fire hooks: afterCreateRow, afterCreateCol, afterRemoveRow, afterRemoveCol, afterChange when appropriate changes are de..." (2013-08-12)
  - 48dd47a5cc "observeChanges now works with browsers that support native Object.observe method." (2013-08-13)
  - d501cf730b "Added tests for issue #858, which is now fixed by the latest observeChanges plugin enhancements." (2013-08-13)
  - 69adc0f603 "update to version 0.3.5 - again fixes problems with `observeChanges` in Chrome (native Object.observe)" (2013-10-28)
  - CHANGELOG 0.9.2; issue #858 "Error adding row when column sorting is in effect"

## Context

Handsontable reads the data array the application passes in. When the application changed the array directly, the grid did not know.

## Decision

Provide the option `observeChanges`. When on, the plugin watches the data array and re-renders after a change.

## How it works (as built then)

- The plugin uses code from `json-patch-duplex` (Starcounter-Jack/JSON-Patch) to watch objects. In August it prefers native `Object.observe` where the browser has it.
- 6d6024512b moves that code to its own file.
- Changes made through Handsontable's own methods do not trigger a second render (7873f36aa6).
- Direct changes by the application fire `afterCreateRow`, `afterRemoveRow`, `afterChange` and the column hooks (dd194e6213).
- The Web Component turns it on by default (see that record).

## Alternatives considered

Not recorded in the history.

## Consequences

- The plugin depends on a third-party shim whose version was updated again in October (69adc0f603).
- Behavior differs between browsers with and without `Object.observe`. Inferred from the October fix.
- Issue #858 was resolved by this work, per the test commit.

## Open questions / not recorded

- Why the plugin copies the library instead of loading it. Not recorded in the history.
