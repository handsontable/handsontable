# MoveCells plugin — dragging a selection to another place

The `moveCells` plugin lets the user grab the border of a selection and drag the whole block elsewhere
(hold the copy modifier to copy instead of move). Read this before touching `moveCells.ts` or `helpers.ts`.

`PLUGIN_PRIORITY = 25`, and `isDragActive()` is reachable through `getPlugin` **only** so DragToScroll can
ask whether this plugin accepted a press. It is internal, not public API.

## Four guards before anything is written, and each one earns its place

`moveCellRange()` runs several full passes over the source and target regions before a single value
changes: two read-only scans, two movable-meta collections and the value snapshot, and the undo journal
then holds the old and new value of every written cell. So the guards run **first**, before any hook
fires, so that nothing is written or journaled for a move that will not happen:

1. **A move onto itself is a no-op.** Without the guard, a plain click on the move band — mousedown and
   mouseup in the same cell — runs the whole commit pipeline for zero data change: a HyperFormula mutation,
   a rewrite of the source region, and an undo entry that pushes the user's real edits out of the stack.
2. **`CELLS_LIMIT = 100000`.** The drag path cannot produce a range near that size; the ceiling protects the
   public `moveCellRange` API called with a programmatically built range. An unbounded range freezes the tab.
3. **One combined `if` covers bounds *and* read-only from either end.** The target read-only case is the
   expected one; the **source** case matters just as much, because `populateFromArray` skips read-only cells
   (`core.ts` exempts only `'UndoRedo.undo'`), so without the check the source values survive and the move
   silently degrades into a copy. With Formulas active it is worse — HyperFormula has already relocated the
   cell, so the engine and the data source diverge. Bounds ride along for the same public-API reason: a
   caller-built range past the grid edge reads `undefined` off the end of the data source and writes it into
   the target instead of failing cleanly.
4. **A merged cell overlapping *either* region rejects the move.** When MergeCells is enabled,
   `mergedCellsCollection.getWithinRange()` is checked against the source **and** the target range, and a
   hit returns `false`. This is the guard that makes `moveCellRange()` "return false for no visible reason"
   on a grid with `mergeCells` — check it first when debugging that.

## `afterMoveCells` fires BEFORE the target is selected

This ordering is load-bearing. With Formulas active, that hook is where the Handsontable data source is
brought back in line with HyperFormula, which has already relocated the cells — selecting first made
`afterSelection` listeners read the stale pre-move value at the target.

The whole move runs in one operation (`move_cells`), so its writes - the Formulas write-back included -
land in one undo step; the step records the source and target ranges (`sourceRange`, `targetRange`) for
the selection an undo and a redo put back. An undo or a redo restores the cells; it does not run the move
again, so `beforeMoveCells` is not asked. Do not reorder.

## The move band swallows the mousedown, and that has two consequences

The band straddles the selection border and calls `stopImmediatePropagation()` + `preventDefault()`, so
`TableView#onCellMouseDown` never runs. Two things it would have done must be done by hand:

- **Mark the instance listening.** The grid may still be unlistened (an outside click with
  `outsideClickDeselects: false`, or focus parked on another instance). The drag's Escape no longer needs it (the
  drag controller listens for Escape on the document), but the keyboard after the drag does.
- **Select the cell under the pointer on a same-cell gesture.** A press that starts and ends in one cell is
  a click, not a move — and because the bands straddle the border, that press can resolve to the cell just
  *outside* the range. Committing there would shift the block by one cell on a plain click, and on macOS a
  Ctrl+click would commit a spurious copy the same way.

## Two more input rules

- **A right-press must not start a move.** It opens the context menu; without the guard the release would
  also commit a move.
- **Narrow mouse events cross-realm.** The grid may live in an iframe, where the event's `MouseEvent`
  constructor belongs to the child realm — never `instanceof MouseEvent`. The SelectionHandles plugin
  narrows the same way; keep them matching.

## The drag ghost lives outside the theme scope

`#createGhost` builds the drag preview outside the themed subtree, so theme tokens may not resolve. That is
what `GHOST_BORDER_WIDTH = '1px'` is for — a fallback mirroring the `main` theme's selection border. It is
**only** a fallback; do not promote it to the primary value.

## `clampMoveTarget()` clamps by the grab offset, not the pointer

`helpers.ts` derives the target's top-left from `pointer − grabOffset`, then clamps so the whole block stays
inside the grid (`maxRow = totalRows − rangeHeight`). Clamping the pointer instead would let the block hang
off the edge.

## The drag preview is drawn over frozen rows and columns too

`#positionGhost` cuts the target range down to the cells that are drawn, then measures the first and the last
one. "Drawn" is three bands per axis, not one: the frozen tracks at the start, the tracks the scrolled table
renders (`getFirstRenderedVisibleColumn()` to `getLastRenderedVisibleColumn()`), and the frozen tracks at the end
(`clampToDrawnBands()` in `helpers.ts`). The first version looked at the scrolled table's band only, so the
preview was hidden over a `fixedColumnsEnd` column, and over a `fixedColumnsStart` column once the grid was
scrolled sideways, while the drop still landed there. The cells are read with `getCell(row, col, true)`, which
answers from the overlay that draws them. Pinned by the two `frozen` cases of `tests/e2e/move-zone.spec.ts` and
`__tests__/helpers.unit.js`.

## The drag lives in the drag controller

`#onSelectionEdgeMouseDown` calls `hot._getDragController().press()` (`../../dragController/AGENTS.md`) with
`threshold: 0`, so the first move starts the drag. `onMove` updates the ghost, `onRelease` and `onClick` both run
`#endDrag(true, event)` (the same-cell click rule above decides), and `onCancel` runs `#endDrag(false, null)`. A
press the controller refuses (a button other than the primary one) starts no drag. The plugin has no
`mousemove`/`mouseup` listener, no Escape shortcut and no `beforeLoadData` hook of its own: the controller cancels on
Escape, `blur`, `pointercancel`, `beforeLoadData` and `destroy`, and `disablePlugin()` and `destroy()` call
`cancelOwner(this)`. `isDragActive()` still reads `#drag`, set from the press to the settle.

- **Escape cancels from the press on (`escapeCancelsPress: true`).** The ghost, `ht__moving` and the grabbing
  cursor show at press time, so a user who sees them and presses Escape before any move expects the move to end.
  Without the option the controller ignores Escape until the first move, and the release then ran the click path.
  Pinned by `__tests__/dragEnd.unit.js` and by "starts a move drag from each edge band and cancels on Escape" in
  `tests/e2e/move-zone.spec.ts`, which presses Escape right after the press.
- **A release in a parent frame moves nothing.** The controller also delivers a mouse release from a reachable
  parent frame document, and its `clientX`/`clientY` belong to that frame's viewport, so reading them as the grid's
  dropped the block on an unrelated cell. `#onRelease` commits only a release whose target is in the grid's own
  document; any other ends the drag like a cancel. Pinned by `__tests__/dragEnd.unit.js`.

## A drag ends when the data is replaced

The controller cancels a held drag on `beforeLoadData` (`dataReplace`), which ends it through `#endDrag(false, null)`. The drag names cells of the data it started on, and the release moved the cells of the data
that replaced it (a sheets bar switch). Not on `updateData()`: the React wrapper sends `data` on every re-render, so a parent re-render would cancel the gesture. Pinned by `tests/e2e/sheets-bar-in-flight-drags.spec.ts`.

## Where to look next

- Auto-scroll while dragging, and why this plugin's `isDragActive()` gates it: `../dragToScroll/AGENTS.md`.
- Sibling selection gestures: `../selectionHandles/AGENTS.md`, `../autofill/AGENTS.md`.
- Undo entry shape for a move: `../undoRedo/AGENTS.md`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

This plugin has **no legacy Jasmine spec** — `--testPathPattern='moveCells'` on `test:e2e` matches nothing
and passes vacuously. Its E2E coverage is Playwright:

- `cd tests && npx playwright test e2e/move-cells-api.spec.ts e2e/move-zone.spec.ts e2e/move-cells-undo.spec.ts`
  (plus `e2e/formulas-move-cells.spec.ts` and `e2e/formulas-move-cells-undo.spec.ts` for the engine path)
- `npm run test:unit --prefix handsontable -- --testPathPattern='moveCells'` — `__tests__/` holds
  `rangeGuards`, `readOnlyVeto`, `noopMove`, `metaFootprint`, `hookArgumentSafety`, `helpers` and `dragEnd`, one
  per rule above
