# ManualColumnMove plugin — dragging a column header to reorder

The `manualColumnMove` plugin reorders columns by dragging their header. Read this before touching
`manualColumnMove.ts` or `ui/`.

`../manualRowMove/` is the mirror plugin. The public API shape, the `move` vs `drag` distinction and
`isMovePossible()` are identical; read that file's AGENTS.md for the row-specific parts.

Formulas reloading the engine sheet a grid built without `data` is bound to reloads through `updateData()`, which
keeps the index maps and fires no `afterLoadData`, so no replay runs. When anything but the grid changed the
sheet it falls back to `loadData()` and puts the grid's previous order back after the load
(`../formulas/AGENTS.md`, "A reload of the sheet the syncers are synced with keeps the grid's order"). It reads
this plugin's state through nothing but the index mapper, as for ManualRowMove (`../manualRowMove/AGENTS.md`).

## `move*` and `drag*` take DIFFERENT indexes

This is the single most common mistake with this plugin:

| Method | Index argument | Means |
|---|---|---|
| `moveColumn(s)` | **final index** | where the elements end up |
| `dragColumn(s)` | **drop index** | where the pointer was released |

`dragColumns()` converts the drop index into a final index with `countFinalIndex()`, caches the drop index,
then calls `moveColumns()`. Both fire `beforeColumnMove` / `afterColumnMove` — the hooks always speak the
*final* index.

All of these are **visual** indexes, and `isMovePossible()` bounds them against
`columnIndexMapper.getNotTrimmedIndexesLength()` — the not-trimmed length, not `countCols()`. It rejects
four cases: destination too high (`moved.length + finalIndex > length`), destination negative, any moved
index negative, and any moved index at or past the length. "You can't move more than one element to the
last position" is a consequence of the first.

## A move that changes nothing never reaches the index mapper

`moveColumns()` computes `movePerformed` (`isMovePossible()` and `isColumnOrderChanged()`) before it calls
`columnIndexMapper.moveIndexes()`, and calls it only when that is true. `moveIndexes()` places the moved
columns before the next NOT-trimmed column and does not see a trimmed one in between, so a drop onto the
column's own position used to push it past the trimmed column. The hooks still fire, with `orderChanged:
false`. The sequence change hooks (`afterColumnSequenceChange` and its cache update twin) no longer fire for
such a drop either. The row mirror documents the same rule in `../manualRowMove/AGENTS.md`; keep both in step.
Pinned by `__tests__/noopMoveTrimmedColumns.unit.js` and `tests/e2e/manual-move-trimmed.spec.ts`.

## A move that changes the order lands next to a visible column

`moveIndexes()` puts the moved columns right before the physical column of the visible column at `finalIndex`,
after any trimmed columns in front of it. A move to the last visible position puts them right after the last
visible column, before the trailing trimmed columns. The columns never split a run of neighboring trimmed
columns. The rule is pinned by `__tests__/moveTrimmedPlacement.unit.js`, which mirrors the row plugin's test of
the same name, and the column-moving guide documents it. Landing on the other side of a trimmed block would
change the physical order users see after untrimming, so it is a breaking change. With HIDDEN columns the drop
target steps over the zero-width hidden columns ("Hidden columns have zero width, and the drop target steps over them" below), so a pointer drop on either side of a hidden
block between two visible columns gives one physical order, with the columns after the block. Hidden columns that
end the grid are stepped past too, and there is no self-drop exemption, which the row plugin has. `tests/e2e/manual-row-move-hidden-gap.spec.ts`
pins it for both axes, and the row plugin steps over hidden rows the same way (`getLowerHalfDropIndex()`).

## `isDragging()` is the shared click-versus-drag verdict

```js
isDragging() { return this.enabled && this.hot._getDragController().isDragging(this); }
```

ColumnSorting asks this **on release** to tell a click apart from a drag, so the two plugins cannot disagree
about where that line is — it has no tolerance logic of its own, it just calls
`manualColumnMove?.isDragging()`.

**The drag lives in the grid's drag controller (`../../dragController/AGENTS.md`).** The header press in
`#onBeforeOnCellMouseDown` calls `press()` with `threshold: isPastPointerDragTolerance` (`helpers/dom/event.ts`:
more than `POINTER_DRAG_TOLERANCE`, 3 px, on either axis, the rule `hasPointerTraveled()` uses);
`onPressMove` (before the threshold) and `onMove` (after it) both refresh the guideline, `onRelease` moves the
columns, `onClick` ends a press that never passed the threshold, and `onCancel` runs `#cancelDrag()`. The plugin
keeps no press origin and no move listener of its own. The guideline follows the pointer from the press, as it did
before the controller; the threshold decides only whether the release moves the columns. A cancelled press reports
no move, so the guideline stops with it.
A diagonal move of 3 px on both axes stays a click, as before the controller. Do not add a second tolerance copy
in ColumnSorting or either move plugin: `columnSorting/` contains no tolerance constant and no press-origin tracking.

**The release order holds for ColumnSorting.** Its `afterOnCellMouseUp` hook fires from the Walkontable `mouseup`
listener on the master holder (`3rdparty/walkontable/src/event.ts`), which bubbles before the controller's
`mouseup` on `documentElement`, so `isDragging()` is still `true` there. ColumnSorting's own `documentElement`
`mouseup` is added when it is enabled, after the controller's permanent listener, so the session has settled by
then; its `consumedByMove` flag (set by `afterColumnMove`) cancels the sort in that order.

**One `mouseup` listener stays in the plugin.** `#onDocumentMouseUp` on `documentElement` runs for a release that
no session of this plugin holds (a plain click that selected column headers) and sets the
`after-selection--columns` grab cursor class. It runs after the controller's release listener, so a press of
this plugin has already ended through `onRelease` or `onClick`; both paths share `#syncSelectionClass()`.

The controller also cancels on Escape, `blur`, `pointercancel`, `beforeLoadData` (`dataReplace`) and
`destroy`. The controller binds its `mouseup` on `documentElement` once, when core creates it, so `onRelease`
runs BEFORE `TableView`'s own `documentElement` `mouseup`, as the old listener of the plugin (added on enable,
before `TableView` exists) did.

A press that never traveled is a click, not a move, and bailing out on that also keeps
`beforeColumnMove` / `afterColumnMove` from firing on every header click. The full protocol on the sorting
side — the queued press, the two release signals, the two cancel checks — is in `../columnSorting/AGENTS.md`.

## A selection of several ranges arms no move

`#onBeforeOnCellMouseDown` returns through `#cancelDrag()` while `hot.selection.isNonContiguous()` is true
(Ctrl/Cmd+click headers, or `selectCells()` with several ranges). The press used to arm a drag of the
active range alone and leave the other ranges where they were (DEV-541). With the move not armed, the press
falls through to the ordinary selection.
`moveColumns()` and `dragColumns()` are untouched: the guard is about the gesture. `#onMouseUp` adds the
`after-selection--columns` class (the grab cursor on the selected headers) only while the selection is a
single range, so no header advertises a drag the guard refuses. `../manualRowMove/` has the same guard and
the same class rule. Do not use `isMultiple()` here: it asks whether the ACTIVE range spans several cells.
Pinned by `tests/e2e/non-contiguous-selection-interop.spec.ts`.

## A press another listener claimed arms no move

`#onBeforeOnCellMouseDown` skips a press whose `isImmediatePropagationStopped(event)` is set, the way DragToScroll does: that listener owns the gesture. The FormulaBuilder header pick is the case it was added for. A pick dragged across the headers of a header-selected column armed a move, drew the guideline, scrolled the viewport on each `mousemove` next to the pick's own auto-scroller, and moved the range on release, which closed the edit. A pick that ended without a `mouseup` (a window blur) also left the move pressed for the next release on the page. The check depends on the claiming listener running first in the same hook: FormulaBuilder registers with order index `-1`. The other in-tree claimers (CheckboxHeader, RowSelection, CollapsibleColumns) register after this plugin, so their presses arm as before, until an `updatePlugin()` of this plugin moves its hook to the tail of the list.

## Hidden columns have zero width, and the drop target steps over them

The drop resolution stops on the column under the cursor, **or** on the last column the header covers (its
right edge reaching the header's end). Because a hidden column has zero width, it is stepped over.

**A drop at a column's right edge lands past any hidden columns that follow it**, so releasing at the visible
end of a collapsed group drops *after the whole group* rather than between its visible column and an
adjacent hidden one. That is the intended behavior with CollapsibleColumns and HiddenColumns.

## The backlight starts at the grabbed header level

With nested headers, the grabbed level is the row's distance from the topmost header, and the backlight's
vertical offset is the summed height of every level above it. Getting that wrong makes the drag preview
float above or below the pointer on multi-level headers.

The UI code also carries three deliberate clamps — no backlight past the right edge, none past the left
edge, no guideline outside the table — plus the guideline's default `margin-left: -1px`.

## The start freeze line is positional

No plugin vetoes a move across the start freeze line or of a frozen start column, whether the line comes from
`fixedColumnsStart` or from `ManualColumnFreeze`: the first `fixedColumnsStart` columns are frozen, whichever
columns they are, and a move never changes the count. `ManualColumnFreeze` used to veto both after its first use,
and the reasons it no longer does are in `../manualColumnFreeze/AGENTS.md`.

## The guideline over frozen columns lives in the frozen overlay

The guideline and the backlight start in the master table's hider, and the frozen overlays paint over the
master as a whole: `.ht_master` is a stacking context (`z-index: 0`), so the guideline's `z-index: 205` only ranks
inside it and never outranks the overlay clones (120 to 180). Left in the master, the line of a drop between or in
front of frozen columns is drawn and covered. `refreshPositions()` therefore moves it into the overlay's hider
(the start or the end one) while the hovered column is frozen (`#placeGuideline()`), and `#onMouseUp()` moves it
back. Do not raise a `z-index` to fix this, and do not move the line to the root: the walkontable notes say why the
master's zero is load-bearing, and the root has no clipping or scroll tracking of its own.

- The overlay's table starts at the grid's start edge, so its position is the master one minus the scroll offset
  that the master arithmetic adds for a frozen column. The overlay's hider has no width (measure its table), and a
  drop at the freeze line is clamped to the table's last pixel, because the overlay holder clips anything past it.
- **Only re-parent a guideline that was already appended.** `onMouseDown` appends the guideline and the backlight
  together, guarded by "the guideline is built and not appended". Appending the guideline from `#onMouseUp()` first
  made that guard skip the backlight, and the next drag had none (62 legacy specs failed on it).
- The end overlay's table starts at `hider width + #getEndBandShift() - table width` in the master's coordinates. A
  line at or past that edge, after a scrolling column that is next to the overlay or partly under it, goes to the
  overlay's start edge. Pinned by the guideline tests of `tests/e2e/fixed-columns-end-plugins.spec.ts`.
- **The end overlay takes the line only for a drop the grid accepts** (`#getEndTableForDrop()`). A scrolling column
  cannot land among the end columns, so a line drawn there would promise a move that does not happen.
- The backlight is not moved: it is a plain box that the overlay would clip, and it spans columns that can cross the
  freeze line. A plain `fixedColumnsStart` grid had the same hidden guideline before `ManualColumnFreeze` could be
  used to reach it.
- **A position check cannot see this bug.** The guideline was at the right coordinates under the overlay. Pin it
  with `document.elementFromPoint()` at a body row and assert that the guideline is the element hit
  (`tests/e2e/manual-column-freeze-boundary.spec.ts`, "the drop guideline"); the pointer-events-none backlight
  cannot be probed that way.

## A drag ends when the column order starts over

`afterColumnSequenceChange` with the `'init'` source cancels a held header drag (`#cancelDrag()`), so the release
moves nothing. `initIndexMappers()` is the one place that source comes from: `loadData()`, `updateSettings()` with
`columns`, and new data or a schema with another column layout. The columns a drag holds are visual indexes of the
order it started on, so the release moved other columns. Hooking `beforeLoadData` alone missed the `columns` paths.
A same-shape `updateData()` keeps the order (`fitToLength()`, no `'init'`) and the drag: the React wrapper sends
`data` on every re-render, so a parent re-render must not cancel the gesture.

- **ColumnSorting drops its queued header press on the same change.** A drag starts with a press on the header,
  and the cancel makes `isDragging()` read `false`, so without that the release sorted a column of the new order.
- **`destroy()` cancels too (`cancelOwner(this)`).** The controller outlives the plugin, so a session left
  running called the destroyed plugin on the next move and release. Pinned by `__tests__/destroyMidDrag.unit.js`.
- **`disablePlugin()` cancels too (`cancelOwner(this)`), but not inside `updatePlugin()`.** A drag held while the
  plugin is turned off otherwise kept its state, and the first `mouseup` after it was turned back on moved those
  columns. A restart through `updatePlugin()` (`#restarting`) keeps the controller's session, because the wrappers
  send `manualColumnMove` with every render.
- The sequence change cancels through `cancelOwner(this)`, so the controller's session ends with the plugin's
  state.
- `#cancelDrag()` is also the reset of both mousedown branches that start no drag, so the reset fields cannot drift
  apart. It goes through `#endDrag()`, which `#onMouseUp()` shares and which moves the guideline back to the master
  table.

Pinned by `tests/e2e/manual-column-move-data-replace.spec.ts`.

## Moving without a drag: the keyboard move and the menu items

`Ctrl`/`Cmd`+`Alt`+`G` starts a keyboard move of the columns of the selection, the arrow keys move them one place
per press, `Enter` ends it and `Escape` puts them back. The `move_column_left` and `move_column_right` items join
the default context menu, and the column menu when its list names them. Both are `KeyboardMove` from `../../utils/manualMove/` (read its
`AGENTS.md`), which every step sends through `dragColumns()`, so a step fires the move hooks and records an undo
step the way a drop does. The plugin owns the cancels: `disablePlugin()` (not inside `updatePlugin()`, as for a
drag), the `'init'` column sequence change, a cleared selection (`afterDeselect`) and the grid losing the keyboard
(`afterUnlisten`) end the mode. The selection change that usually comes with a new order ends it too; the `'init'`
cancel covers a change that keeps the selection, and no spec pins that path on its own. `canMove()` answers `false`
while a header press of this plugin is held, so the shortcut cannot start a move whose columns the drag's release
still points at. `#getDropIndexAfter()` is the drop
index a pointer release at a column's far edge gives (past the hidden columns after it); change it together with
the drop resolution in `refreshPositions()`. Pinned by `tests/e2e/manual-move-keyboard.spec.ts`.

## DataProvider blocks this plugin

`registerConflict('dataProvider', ['manualColumnMove', …])`: with a complete server-backed `dataProvider`
configuration, **DataProvider** is the plugin that stays disabled. See `../base/AGENTS.md`.

## Standing TODO

`// TODO: move adding plugin classname to BasePlugin.` — both move plugins add their root class name by
hand. If you move that to `BasePlugin`, do both at once.

## Where to look next

- The row mirror: `../manualRowMove/AGENTS.md`.
- The plugin competing for the same header gesture: `../columnSorting/AGENTS.md`.
- The start freeze line and `restoreColumnPosition`: `../manualColumnFreeze/AGENTS.md`.
- Moving *cells* rather than columns: `../moveCells/AGENTS.md`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='manualColumnMove'`

`__tests__/` splits into `manualColumnMove.spec.js`, `manualColumnMoveUI.spec.js`, `positioning.spec.js`,
`scrolling.spec.js`, `selection.spec.js`, plus `ui/` and `rtl/`. Positioning and RTL catch most UI
regressions.

## `fixedColumnsEnd`: the end columns are a band of their own

`isMovePossible()` also refuses a move that crosses the end line (`#keepsEndBandIntact`), so `moveColumns()`,
`dragColumns()` and the UI all honor it: a move may not change which columns the band holds. An end column
cannot leave the band, a scrolling column cannot land inside it, and a selection that holds both moves only when
the result puts the same columns back in the band (a full saved column order that keeps the end columns last
passes, which is also what the initial `manualColumnMove` array relies on). The band is the last `fixedColumnsEnd`
columns of `hot.countCols()`, so the columns `maxCols` hides lie past it and are not frozen. Nothing is restricted
while `fixedColumnsEnd` is `0`.
Unlike the start side (which no plugin guards, see "The start freeze line is positional"), the end side is
guarded here, because no other plugin owns the end band. `ManualColumnFreeze` additionally refuses to freeze or
unfreeze in a way that would move a column across the end line, so the end band is protected on both paths. The count is
`getFixedColumnsEndCount()`: `clampFixedColumnsEnd(fixedColumnsEnd, fixedColumnsStart, hot.countCols())`, the same
clamp and the same total (capped by `maxCols`) the renderer uses. Do not count over the uncapped source columns, or the
guard protects columns the grid never draws. `fixedColumnsStart` keeps the priority when the bands would overlap.
**It reads the CONFIGURED band, not `hot.view.countFixedColumnsEnd()`.** With `limitFixedToViewport` the view returns
the drawn band, which can be smaller. A move from the scrolling columns into the configured band (columns 22 with an
end band of 10 over 30 columns, while only 2 are drawn) then passed the guard and shifted the columns in between
into the band, so a different set of columns was frozen at the end once the grid grew. The start side keeps reading
the drawn band (`isFixedColumnsStart()`), because the start band is positional and a move across its line changes no
count. This is the same rule `ManualColumnFreeze` and `CollapsibleColumns` follow. **The geometry is the other
way round:** `isFixedColumnsEnd()` positions the guideline and the backlight (`#getEndBandShift()` is added for a
column in the end clone), so it reads `hot.view.countFixedColumnsEnd()`, the band the grid draws, as `manualRowMove`
does. A column that scrolls while its configured band is only partly drawn must not get the shift, or the guideline
lands off by the remaining scroll distance. The guard and the geometry are two questions with two counts.

The backlight and the guideline live in the master's hider and scroll with it, while the end clone stands at the
inline-end edge. `#getEndBandShift()` is the distance between the two, never positive and zero at the inline-end
scroll limit, added for a hovered or grabbed end column the way the scroll offset is added for a start column.
It is read from the rendered boxes (the end clone against the hider: `clone.right - hider.right` in LTR,
`hider.left - clone.left` in RTL), not computed from the scroll metrics. The first version used
`scrollX + window.innerWidth - hiderWidth` for a window-scrolled grid; that ignores the offset of the grid's root
in the page (a body margin shifted the guideline by exactly that margin) and counts the vertical scrollbar.
The boxes serve a grid the element scrolls and a grid the window scrolls alike.
Pinned by `__tests__/fixedColumnsEnd.unit.js` (including hidden and trimmed columns: the band is the last
`fixedColumnsEnd` VISUAL columns of the not trimmed ones, a hidden column in it is part of the band but not drawn)
and `tests/e2e/fixed-columns-end-plugins.spec.ts` (element scroll and window scroll, LTR and RTL).
