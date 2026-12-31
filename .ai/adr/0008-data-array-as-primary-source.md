# 0008. Keep cell values in a data array and use the DOM table only for presentation

- Status: Accepted (reconstructed from history)
- Date: 2012-05-13
- Evidence:
  - e00fdb4f2e "use datamap array for faster reading of data (from now on, datamap is the primary data source. The DOM <table> element is just used for presentation)" (2012-05-13)
  - cb17e9853f "move getText method to datamap" (2012-05-13)
  - e516e64555 "performance: use datamap instead of data("originalValue")" (2012-05-13)
  - 789a88d8f8 "bugfix: HTML special chars should be preserved in data map but escaped in DOM (#147)" (2012-09-19)
  - 17a5d140c9 "feature: Handsontable now binds data as reference. Object data source supported as well. Rename rows/cols parameter to startRows/startCols" (2012-09-18)

## Context

Until May 2012 the value of a cell lived in the `<td>`. Reading data meant reading the DOM (`td.html()`), and the original value during editing sat in jQuery `data("originalValue")` on the cell. This is the design from the first commit (see the record on the plugin and hidden textarea). Reading and copying large selections required touching every cell.

## Decision

Introduce `datamap`, a two-dimensional array inside the instance, as the primary store of values. All reads (`getData`, copy, editing) and writes (`setDataAtCell`, paste, `populateFromArray`) go through it. The `<table>` is rendered from it and holds no state of its own.

## How it works (as built then)

- `datamap.get(row, col)`, `datamap.set(row, col, value)`, `datamap.getAll()`, `datamap.getRange(start, end)`, `datamap.createRow()`, `datamap.createCol()` in `jquery.handsontable.js` (later `src/core.js`).
- Copy builds its text from `datamap.getRange` instead of cell HTML.
- Edit start stores the old value from `datamap.get` rather than from `$td.data("originalValue")`.
- Escaping: values stay as typed in the map and are escaped only when written to the DOM. This became an explicit rule in 789a88d8f8 (listed in the 0.6.0 changelog).

## Alternatives considered

Not recorded in the history. The commit message says the motive is "faster reading of data".

## Consequences

- The commit message says reads are faster. The paste benchmark log added later (a2fbcc8553, `benchmark/paste.js`) records 2.82 ops/sec before e516e64555 and 2.84 ops/sec at it: no visible change for paste. The larger gains in that log come from the changes in the record on per-cell cost.
- The array is the base for undo and for the later data-binding changes: object rows, `columns`, `dataSchema`, and binding by reference (see the record on data bound by reference).
- The table can be rebuilt from the array. Inferred from the code: this made it possible to render only part of the data later (see the record on Walkontable, which takes `data: instance.getDataAtCell`).

## Open questions / not recorded

- The benchmark log measures paste only. Whether reads (`getData`, copy) became faster is not measured in the history.
