# 0003. Report edits as arrays of [row, col, old value, new value] through onBeforeChange and onChange callbacks

- Status: Accepted (reconstructed from history)
- Date: 2011-05-31
- Evidence:
  - ed072dc41c "add callback onChange" (2011-05-31)
  - 42248bfd2b "changes that allow for undo/redo" (2011-10-18; `onChange` receives `[[row, col, old, new]]`)
  - 43e4952df4 "feature: new callback onBeforeChange, used to make validation before cell value is changed" (2012-05-23)
  - cd65e528bf "feature: add source param to onChange callback" (2012-07-17)
  - 5a4de2e5aa "refactor: create event beforedatachange" (2012-08-02)
  - e3f9e7a4ad "feature: `this` in onChange, onBeforeChange, onSelection points to grid container - like in jQuery event (issue #152)" (2012-09-25)
  - CHANGELOG 0.6.0: "keyword `this` in onChange, onBeforeChange, onSelection callbacks points to container HTML element"

## Context

The first callback, `onChange`, was called with no arguments (ed072dc41c). Users had to read the grid to find what changed. Undo (see the record on undo and redo) needed the old values too.

## Decision

Describe every edit as a tuple `[row, col, oldValue, newValue]` and pass an array of tuples to the callbacks. Offer two callbacks as configuration options: `onBeforeChange(changes)`, which can veto or rewrite changes, and `onChange(changes, source)`, which reports them after the fact. Fire both for typing, paste, fill, undo, and `loadData`, and name the origin in `source`.

## How it works (as built then)

- Validation contract in `onBeforeChange`: setting `changes[i][3] = false` rejects one change, returning `false` rejects all of them. The demo in 43e4952df4 rejects the word "foo" per cell and the whole paste if it contains "nuke".
- Internally, 5a4de2e5aa routed the callbacks through jQuery events on the container (`beforedatachange.handsontable`, `datachange.handsontable`). Core code and extensions listen to the events. The configuration callbacks are one listener among them.
- `source` values seen in this period include `'loadData'`, `'populateFromArray'`, `'edit'`, `'alter'`, `'undo'`, and `'redo'`. cd65e528bf added `source` so a page could skip saving the change caused by the initial `loadData`. The demo changed from a `first` flag to `source === 'loadData'`.
- From 2012-09-25, `this` inside each callback is the container element.

## Alternatives considered

Not recorded in the history.

## Consequences

- Callbacks are options of one grid. A global registry of hooks came later for plugins only (see the record on plugin hooks).
- The tuple shape is the input to the undo log and to other extensions.
- The one-array-per-operation shape is kept for pasted ranges, so a paste of many cells is one call.

## Open questions / not recorded

- Why callbacks as options rather than only jQuery events is not recorded. The jQuery events existed internally from 2012-06-04 (debb277e92) and were documented later, if at all. Not verified in this period.
