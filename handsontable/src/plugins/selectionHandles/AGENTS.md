# SelectionHandles plugin — desktop selection edge handles

The `selectionHandles` plugin draws grab handles on the selection's edges and resizes the selection when one
is dragged. Read this before touching `selectionHandles.ts` or `helpers.ts`.

**Desktop only.** The mobile equivalent is a separate plugin with a separate gesture model —
`../multipleSelectionHandles/`. Do not merge them; the touch path has rules this one does not need
(per-finger identity, `touchcancel`).

## Opt-in, strictly

`isEnabled()` is `getSettings()[PLUGIN_KEY] === true` — an exact comparison, not `!!`. So a truthy object
does **not** enable it. `PLUGIN_PRIORITY = 24`.

## `isDragActive()` exists for one caller

DragToScroll must not start auto-scrolling for a press this plugin rejected, and the hook it listens on
(`afterOnSelectionHandleMouseDown`) fires unconditionally from `TableView`. So `isDragActive()` is reachable
through `getPlugin` — marked `@private`, not public API. Priority 24 against DragToScroll's 100 is what
guarantees this plugin's state is already settled when that guard reads it. See
`../dragToScroll/AGENTS.md`.

## The drag session is one object, cleared in one place

`#drag` holds the edge, layer, the four range bounds, the focus cell, and `original` (clones of the range's
`from`, `to` and highlight at the press, for a cancel). Alongside it: `#lastCoords`,
`#bodyCursor` (the host cursor, saved so it can be restored) and `#pointerPosition` (so an auto-scroll can
continue the resize without a new pointer event).

`#endDrag()` is the single teardown, and `disablePlugin()` calls it, then `cancelOwner(this)`, **and** clears the hovered layer
(`selection.setHandlesHoveredLayer(null)`). Clearing fields by hand instead leaves the host cursor stuck or
a handle painted as hovered.

## The drag runs on the drag controller

`#onHandleMouseDown` hands the press to `hot._getDragController().press()` (`../../dragController/AGENTS.md`) with
threshold `DRAG_THRESHOLD` and the plugin as the owner. The plugin binds no `mousemove` or `mouseup` for the drag:
`onStart` sets `#pressMoved`, `onMove` is `#onMouseMove` (called only past the threshold), and `onRelease` and
`onClick` are `#onHandleMouseUp`, so a sub-threshold release arms the pick. `#onDragCancel` handles the cancel:

- Escape while dragging, the context menu (`contextmenu`), a lost window focus (`blur`), `pointercancel`,
  `lostcapture` and an `api` cancel put the range back (`original` written to the layer through `setRangeEnd`,
  which fires the selection hooks once) and then run `#endDrag()`, which restores the body cursor and the
  `ht__resizing-selection--*` class. Only a drag that passed the threshold changed the range, so only that one is
  put back.
- `dataReplace`, `replaced` and `destroy` only run `#endDrag()`: the coordinates belong to the data that left, a
  newer press owns the pointer, or the grid is going away.
- `disablePlugin()` and `destroy()` end the drag (`#endDrag()`) before `cancelOwner(this)`, so they put nothing
  back, as before.

Pinned by `__tests__/dragCancel.unit.js`.

## A click on a handle arms a pick: "click, then click" (WCAG 2.5.7)

A press and release on a handle that move less than `DRAG_THRESHOLD` (3px) are a click. `#onHandleMouseUp` (the drag controller's release of a session, which replaces `#endDrag` there) arms `armPick()` (`../../utils/armedPick.ts`) with the session as it was when the handle was pressed, and the next click on the grid runs `#resizeSelection()` with that session and the click's position, so a pick moves the edge exactly as the drag's last `mousemove` would, `clampEdge()` included. `#resizeSelection()` takes the session as an argument for that reason: `#drag` is already `null` when the pick runs. The pick does nothing when the layer's range is no longer the one the handle was clicked on (a key moved it). A second click on the same handle ends the pick (`#pressedWhileArmed`); another handle starts its own. The armed handle gets the root class `ht__picking-selection--<edge>` and the held style. `#onMouseMove` (and `#onAfterScroll`) resize only once the press has moved past the threshold (the controller's `threshold`, and `#pressMoved` for the scroll): the handle is a 4px strip on a cell border, and a pointer that slips onto the next cell during a click would otherwise change the selection the pick is armed for. A press or click outside the grid ends the pick and goes to the page (`armPick()`'s `root`). A change of the selection ends it too (`#onAfterSelection`, on `afterSelection`): after a key moved the selection the armed handle is gone, and a pick that stayed would swallow the next click. While a pick waits, the hover is frozen (`!this.#pick` in `#onCellMouseOver`, `#onRootMouseLeave` and `#onDocumentMouseUp`), because the target cell lies outside the selection and a hover that followed the pointer would take the armed handle away; `#pointerInside` keeps where the pointer is meanwhile, and `#syncHoveredLayer()` hands the hover back when the pick ends. The pick is cancelled in `disablePlugin()` and `destroy()`. A handle is thin (4px), so a release that lands beside it is possible: `armPick()` picks only with a click whose press it saw, which keeps that click from picking at once.

## `clampEdge()` — an edge may not cross its opposite

`helpers.ts` clamps by which edge is being dragged: `top`/`start` take `Math.min(bounded, oppositeIndex)`,
`bottom`/`end` take `Math.max(...)`. Both are floored at 0. That is what stops a drag from inverting the
range instead of resizing it.

## Hover must never replay the selection

The hover wiring (`#onCellMouseOver`, `#onRootMouseLeave`, `#onDocumentMouseUp`) only decides which layer shows
the handles. `Selection#setHandlesHoveredLayer` stores that layer and fires the `afterSetHandlesHoveredLayer`
local hook, and core answers with `view.render()`. That is enough, because the layer is read only when the
borders are drawn (`isAdjustHandlesVisibleFor`, through the `adjustHandlesVisible` border setting).

It used to call `selection.refresh()`, which clears and replays every layer through `setRangeEnd` with the
source `'refresh'`. Two things came with that, both on every hover in and out: the public selection hooks
(`beforeSetRangeEnd`, `afterSelection`, `afterSelectionEnd` and their `ByProp` twins) fired, and core's
`afterSetRangeEnd` scrolled the range back into view, because `'refresh'` is not one of its ignored scroll
sources. For that source `getComputedRowTarget` (`core/viewportScroll/utils.ts`) picks the range's FIRST row
when the range starts above the viewport and its last row only when it ends below it. A wheel scroll moves
cells under a resting pointer, so each crossing of the range edge snapped a downward scroll back to the
range's first row and the scroll stalled (DEV-3085).

Two rules follow. Never route a hover-only state change through `refresh()`. And use `view.render()`, not
`hot.render()`: the latter forces a full draw, which re-runs every rendered cell's renderer on a hover.
`tests/e2e/selection-handles.spec.ts` ("selectionHandles hover") pins the scroll offset (with the range end
below the viewport, and with the focus cell scrolled off the top), the hook log, an exact wheel distance, a
layer-to-layer hover, and zero cell repaints across a hover in and out (the last one is what fails if
`hot.render()` replaces `view.render()`).

## Two input rules

- **A right-press must not start a resize.** It opens the context menu; without the guard the release would
  also commit a resize. The guard is the drag controller's: `press()` starts no session for another button
  than the primary one, and the plugin then sets nothing up.
- **`mouseleave` on the root element and `mouseup` on `documentElement`** are raw listeners for the hover, not
  hooks. They go through `this.eventManager`, so `disablePlugin()` removes them. The drag's own release comes
  from the drag controller, which also listens on `documentElement`, so a drag that ends outside the grid still
  ends.

Mouse events are narrowed without `instanceof MouseEvent`, because the grid may live in an iframe whose
constructor is a different realm's. MoveCells narrows identically.

## Where to look next

- Mobile handles, and the touch rules this plugin does not carry: `../multipleSelectionHandles/AGENTS.md`.
- Auto-scroll while dragging: `../dragToScroll/AGENTS.md`.
- Sibling gestures on the same selection: `../moveCells/AGENTS.md`, `../autofill/AGENTS.md`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:unit --prefix handsontable -- --testPathPattern='selectionHandles'`

`__tests__/lazyBorderElements.unit.js` pins that the handle elements are created lazily — a grid with no
selection must not pay for them.
