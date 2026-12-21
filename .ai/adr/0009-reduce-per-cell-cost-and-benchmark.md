# 0009. Keep per-cell work low: delegated events, one border overlay for the selection, native DOM in hot paths, and a benchmark page

- Status: Accepted (reconstructed from history)
- Date: 2012-05-14
- Evidence:
  - 53f9dc6532 "optimization: remove jQuery from createRow, createCol, createCell. move bind to bindCellActions" (2012-05-14)
  - cf40ce4585 "optimization: save a LOT of time in populateFromArray by not binding callbacks to each table cell; instead use jQuery 'live' style on…" (2012-05-14)
  - 17f3b5fcc0 "optimization: save some function calls. tested that appendChild is faster than innerHTML for tables, so I will keep using it" (2012-05-14)
  - d3ca342fa4 "optimization: save a LOT of time by not changing className of each highlighted cell; instead use a div element beyond the table" (2012-05-15)
  - 73256170a5 "move selection to a separate class to allow multiple DRY borders" (2012-05-20)
  - f7902bb73f "optimization: use native DOM properties instead of jQuery" (2012-05-30)
  - a2fbcc8553 "benchmarking, with measurements log" (2012-05-30; `benchmark/paste.html`, `benchmark/paste.js`, Benchmark.js)
  - 59980eb397 "tests: copy performance test to test/ dir (it needs rework)" (2012-11-14)

## Context

After 2012-05-13 the data lived in an array (see the record on the data array), but pasting and selecting large areas was still slow. Each cell had its own event handlers, and the selection added a CSS class to every selected cell. The earliest performance work in the history is from November 2011: avoid `$.find` and `$.html()` (c02f46f6bb, 1d497280f9, 2cf94b7709), and the size of the file was tracked in commit messages ("unfortunately, code is now 22 KB :(" in da4445076d).

## Decision

Make per-cell cost, not total code size, the main performance target. Apply these rules:

1. Attach mouse handlers once on the table and delegate (jQuery "live" style), not on each `<td>`.
2. Draw the selection with absolutely positioned `div` elements over the table (a background and a border), not by changing the class of each selected cell.
3. Use native DOM properties and `appendChild` in code that runs per cell, instead of jQuery.
4. Measure paste speed with a Benchmark.js page and keep the results in the page's header comment.

## How it works (as built then)

- `selectionBg` and border `div` elements are created once and moved with `top`, `left`, `width`, and `height` computed from the first and last cell of the selection (d3ca342fa4, d56dd43249 "border appear method now takes only first and last cell").
- 73256170a5 generalized the border into a `Border` class so that a second border (the current cell) could be drawn too (81dfd1fc1a splits `selectionArea` into `selectionBorder` and `currentBorder`).
- `benchmark/paste.js` times pasting a large generated data set (`benchmark/src/bigdataStr.js`) with Benchmark.js. Its header holds a table of revision, date, ops/sec, and description. On 2012-11-14 it moved to `test/benchmark/`, with the note that it "needs rework".
- Numbers in that table (ops/sec for the paste test): 1.93 after 53f9dc6532 (native DOM in createCell), 5.94 after cf40ce4585 (delegated events), 5.97 after 17f3b5fcc0, 5.73 after d3ca342fa4 (border overlay), 5.58 after d56dd43249. Before the series the table shows 2.82 to 2.84. A fix in between (025d556418) lowered it to 1.19.

## Alternatives considered

- `innerHTML` for building table rows. 17f3b5fcc0 reports "tested that appendChild is faster than innerHTML for tables". The measurements are not in the commit.

## Consequences

- The border-over-table idea is kept after the move to Walkontable, which has its own `WalkontableBorder` class (src/3rdparty/walkontable.js at 950ed6b047) and a render flag that redraws only borders (621bc8ce69 "performance: use forceFullRender flag...", 2012-12-21).
- The benchmark is a manual page. No automated performance check exists in this period.
- Code uses both jQuery and native DOM calls in the same file, which later cleanups had to reconcile. Not verified in this period.

## Open questions / not recorded

- The border overlay (d3ca342fa4) shows a small drop in the paste table (5.97 to 5.73), not a gain. Its commit message says "save a LOT of time". The benchmark covers paste only, so the claim may refer to selection work that it does not measure. Not recorded in the history.
- The table has one number per revision with a stated spread of 1 to 4 percent. How the machine and browser were chosen is not recorded.
