# 0012. Row and column headers as separate blocked tables

- Status: Superseded by [0021](0021-walkontable-rendering-engine.md) (reconstructed from history)
- Date: 2012-06-18
- Evidence:
  - 800e59531e "feature: row and column headers. new methods selectCell, deselectCell" (2012-06-18)
  - 870ac27b43 "refactor: create colHeader extension" (2012-07-05)
  - 31efe218af "refactor: register row/col header from extension" (2012-07-06)
  - e53aa21923 "refactor: separate undoRedo, blockedRows, blockedCols into separate files" (2012-07-09)
  - 5cbb9d8c44 "experimental: add virtual scrolling to avoid row/column header flicker on mouse scroll" (2012-09-08)
  - 2659884862 "remove rowHeader, colHeader, blockedCols,, blockedRows files" (2012-12-08)
  - CHANGELOG: 0.4.2 (headers), 0.6.0 (virtual scrolling)

## Context

Until June 2012 the grid was one HTML table with data cells only. Users could not label rows and columns. The grid sat inside a container that scrolled.

## Decision

Draw headers in extra tables placed next to the data table, and keep them in step with it. Do not add header cells to the data table.

## How it works (as built then)

- Inferred from the code at 800e59531e and e53aa21923: classes `BlockedRows` and `BlockedCols` each manage a separate table. Their cells hold the header labels.
- Each header table sits in a `div` with `position: absolute`, placed at the position of the data table inside the container. It re-measures its dimensions on `datachange.handsontable` after a 10 ms timeout.
- 800e59531e also adds the public methods `selectCell` and `deselectCell`, so the headers can drive selection.
- 870ac27b43 and 31efe218af move the code to a `colHeader` extension and register it from there. 2012-07-09 puts `BlockedRows` and `BlockedCols` in their own files.
- The `rowHeaders` and `colHeaders` options turn the headers on. They take `true` or an array of labels.

## Alternatives considered

Not recorded in the history. The commit messages describe what was added, not what else was tried.

## Consequences

- 5cbb9d8c44 (2012-09-08) says it adds virtual scrolling "to avoid row/column header flicker on mouse scroll". That is evidence that keeping the header tables aligned during scroll had a visible flaw.
- Three structures (data table and two header tables) had to be kept aligned in size and position.
- This design is replaced by the rendering engine in the record on Walkontable. 2659884862 deletes the four header files on 2012-12-08.

## Open questions / not recorded

- Whether a single table with a frozen header row was considered.
- The reason for separate tables. Not recorded in the history.
