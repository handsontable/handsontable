# 0027. Let an editor open a second Handsontable instance

- Status: Accepted (reconstructed from history)
- Date: 2013-03-20
- Evidence:
  - d7956b1e12 "feature: HandsontableEditor initial release" (2013-03-20)
  - 33e7ce74c5 "Handsontable editor: keyboard and mouse event listeners that don't break event propagation" (2013-03-23)
  - cdab67ec59 "feature: Handsontable in Handsontable editor" (2013-03-25)
  - 0983c634af "Handsontable 0.8.16" (2013-03-26)
  - CHANGELOG 0.8.16

## Context

Cells could be edited with a text editor, a checkbox or the autocomplete editor. The autocomplete editor used Bootstrap Typeahead, an external widget. The commits do not state why a grid-based editor was wanted.

## Decision

Add an editor whose dropdown is a Handsontable instance. The cell's `handsontable` option holds the settings of the inner grid.

## How it works (as built then)

- `src/editors/handsontableEditor.js` builds a container under the cell and creates a nested instance inside it.
- The editor passes key presses to the inner grid and takes the selected value back into the cell.
- 33e7ce74c5 changes the listeners so that events still propagate to the outer grid.
- `demo/handsontable.html` shows a cell that opens a small table.

## Alternatives considered

Not recorded in the history.

## Consequences

- The editor became the base for the later autocomplete editor (see the record on replacing third-party UI dependencies).
- Two instances share one document, so keyboard and mouse listeners needed care (33e7ce74c5).

## Open questions / not recorded

- Why the team chose a nested grid rather than a plain list. Not recorded in the history.
