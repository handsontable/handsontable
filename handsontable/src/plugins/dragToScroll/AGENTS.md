# DragToScroll plugin — auto-scroll while dragging

The `dragToScroll` plugin scrolls the viewport when a drag reaches its edge. Read this before touching `dragToScroll.ts`, `autoScroller.ts`, `scrollTimer.ts`, or `utils.ts`.

It owns **only the scrolling**. Whoever started the drag owns the selection: this plugin extends the selection itself for a plain cell drag and for nothing else.

## Two input paths, and the mobile one is easy to forget

The plugin listens on the document of `rootWindow` **and every parent frame** (`registerEvents()` walks up with `getParentWindow`). iPadOS 13+ is included: `MultipleSelectionHandles` enables via `isMobileOrIpadOS()`, not `isMobileBrowser()` alone (DEV-1081).

- **Mouse:** `mousemove` feeds positions, `mouseup` ends the drag.
- **Touch:** `touchstart` / `touchmove` / `touchend` / `touchcancel`. These are not optional — no browser fires `mousemove` while a finger is down, so without them the plugin is dead on mobile. That was issue #11658.

Both paths funnel into `#trackPointer(clientX, clientY)`. Add new pointer sources there, not in a copy of it.

Rules that cost real bugs to learn:

- **Follow one finger, by `Touch.identifier`.** `#onTouchStart` records the identifier from `getFirstChangedTouch()` and everything after keys off it. The whole-screen `touches` list answers a different question than the one this plugin has: `touches[0]` is the first finger placed *anywhere* (a thumb already resting on the grid, not necessarily the one on the handle), and "no fingers left" is not "my finger left".
- **End on `touchcancel` as well as `touchend`, and only for the drag's own finger.** Browsers cancel gestures often on a real phone — a system gesture, an incoming call, the browser claiming the touch for scrolling — and `touchend` then never fires. Both events fire **once per finger**, so `#onTouchEnd` (bound to both) returns early while `getTouchPointById(event, this.#dragTouchId)` still finds the finger. Ending on any finger would let a palm kill a live drag, with no re-arm path short of a new `touchstart`; ending only when the screen is empty leaves the plugin listening after the drag finger is gone.
- **Ignore later `touchstart`s while a drag is running.** Each extra finger fires one, and MultipleSelectionHandles still reports a drag, so re-arming there would hand the drag to the newest finger.
- **Narrow touch events with the `helpers/dom/event.ts` helpers** (`hasTouchList`, `getFirstChangedTouch`, `getTouchPointById`), never `instanceof TouchEvent`: this plugin listens across frames, each frame has its own constructor, and desktop Safari has no `TouchEvent` at all.

## Arming: the drag's owner decides, this plugin asks

`#setupListening(kind, event, controller)` computes the boundaries and starts listening. It is reached five ways, and four of them are hooks:

| Drag | Entry point | Guard |
|---|---|---|
| plain cell drag-select | `beforeOnCellMouseDown` | skipped when `selectionMode: 'single'` |
| autofill corner | `afterOnCellCornerMouseDown` | — |
| move-cells edge band | `afterOnSelectionEdgeMouseDown` | `getPlugin('moveCells').isDragActive()` |
| desktop selection handle | `afterOnSelectionHandleMouseDown` | `getPlugin('selectionHandles').isDragActive()` |
| **mobile selection handle** | its own document `touchstart` | `getPlugin('multipleSelectionHandles').isDraggedBy(touch.identifier)` |

The guards exist because those hooks fire unconditionally from `TableView`, while the owning plugin may reject the press. Without the check, auto-scroll would run with no drag in progress.

**A stopped mousedown is not armed.** The `beforeOnCellMouseDown` path returns early when an earlier listener called `stopImmediatePropagation()` on the event. Such a listener owns the gesture: `TableView` skips its selection handling for it, so there is no selection to extend, and the owner scrolls on its own if it needs to. The FormulaBuilder reference drag is one in-tree case, and the one the check was added for. Its own edge auto-scroller drives the drag, and arming here as well scrolled the viewport twice per tick. It used to work around that by disabling and re-enabling this plugin on every pick, which re-registered these hooks at the tail of every list. The check depends on the stopping listener running first in the same hook, which FormulaBuilder guarantees with order index `-1`. **Three other in-tree listeners stop the press too**: `rowSelection`, `checkboxHeader` and `collapsibleColumns` (on their checkbox and indicator presses). At init they register after this plugin (priority 385, 390 and 290 against 100), so this listener runs first and arms as before. After an `updatePlugin()` of this plugin its hook moves to the tail of the list, behind theirs, and from then on their stopped presses do not arm auto-scroll. That is a behavior change (in the changelog), and harmless for those presses, which select no range to scroll.

**The mobile guard asks about one finger, not about the gesture.** `isDragged()` only says that *some* handle is held, and it stays `true` for the whole drag - so it also arms auto-scroll for any later finger landing anywhere in the document, with no handle press of its own. `isDraggedBy(touch.identifier)` asks whether *this* finger is the one on the handle, which is the question the guard actually needs.

**The ordering the guards depend on comes from two different mechanisms — do not mix them up.**

- For the *hook* paths it is `PLUGIN_PRIORITY`: MoveCells is 25 and SelectionHandles 24, against this plugin's 100, so their state is already settled when the guard reads it.
- For the *mobile* path there is no hook at all, so priority is irrelevant (MultipleSelectionHandles is 160 — it would run *after*). The guarantee is **DOM bubbling**: that plugin listens on `rootElement`, a descendant of the document this plugin listens on, so it has already recorded the drag. `EventManager` ignores a handler's `return false`, so the event really does keep bubbling.

## The auto-scroller runs on its own timer

`ScrollTimer#tick` reschedules itself. Consequences:

- **One move past the edge is enough to start it**, and it keeps scrolling while the finger or mouse rests. Tests must not assume a fresh event per scroll step — assert on progress over time instead (see `tests/AGENTS.md`).
- It stops when `check()` reports a zero diff, when `scrollViewportTo` reports no movement (`stopVertical` / `stopHorizontal`), or on `unlisten()`.
- `unlisten()` is the single teardown: it clears the drag kind, the last pointer position, the controller and the timers. Reach for it rather than clearing fields by hand.

## Selection extension is per drag kind

`#onAfterScroll` extends the selection **only when `#activeDragKind === 'cell'`**. Corner, move and handle drags return early on purpose — autofill, MoveCells, SelectionHandles and MultipleSelectionHandles each own their own `afterScroll` continuation. Adding extension here for another kind means two plugins fighting over the same range.

`#onAfterSelection` sets `preventScrolling.value = true` while listening and outside the viewport, so `setRangeEnd` does not scroll-into-view and undo the auto-scroll. It is deliberately limited to the active-drag window, or ordinary `selectCell` calls would stop scrolling into view.

## A data load ends the auto-scroll of a drag

The drag controller cancels the running session on `beforeLoadData` (`dataReplace`, a sheets bar switch, a
DataProvider fetch), and every cancel except `replaced` calls `unlisten()` here (`../../dragController/AGENTS.md`).
So a load ends the auto-scroll of every drag the controller runs: the range selection drag (`cell`), MoveCells
(`move`), Autofill (`corner`) and the handle drags. Without it the held button kept scrolling the data that replaced
the drag until the release. `#onBeforeLoadData` still calls `unlisten()` for the `move` and `corner` kinds; with the
controller in place it is a second stop for the same case. Only a `cell` auto-scroll armed with no session (a
`beforeOnCellMouseDown` run with no press behind it) keeps scrolling across a load. Pinned by
`__tests__/selectionDragOwnership.unit.js` and `../../dragController/__tests__/dragController.unit.ts`.

## The fill handle auto-scroll follows the Autofill session

`afterOnCellCornerMouseDown` fires for any button that is not the right one, while Autofill starts a session for the
primary button only. `#onCellCornerMouseDown` arms the `corner` auto-scroll only while the controller holds an
Autofill session (`isPressed(autofill)`, read after Autofill's own listener, priority 20 against 100), as the `move`
and `handle` kinds ask `isDragActive()`. A middle press on the fill handle therefore scrolls nothing. Pinned by
`__tests__/selectionDragOwnership.unit.js`.

## Where to look next

- The mobile drag that drives this plugin: `../multipleSelectionHandles/AGENTS.md`.
- Interval curve: `utils.ts` `calculateInterval` (logarithmic, `interval` + `rampDistance` settings).
- Clamping a pointer to a cell: `helpers/dom/cellCoords.ts` `getCellCoordsFromMousePosition`.
- Plugin contract, hooks, settings validation, lifecycle: `handsontable-plugin-dev` skill.

## The row headers sit on the inline-start side, in the boundaries too

`#setupListening()` shrinks the scroll boundaries by the row header width on the side where the row headers are:
the left edge in LTR, the RIGHT edge in RTL. Reserving it on the left in RTL (the first version) made a pointer
over the leftmost columns count as past the viewport edge, which with `fixedColumnsEnd` (the end columns stand on
the left in RTL) scrolled the master away and ended the selection on a scrolling column. The same applies to any
grid with row headers: the 50 px strip next to the inline-end edge in RTL used to start the auto-scroll early.
Pinned by `tests/e2e/fixed-columns-end.spec.ts` ("selects a range by dragging onto the last end column", RTL) and
`tests/e2e/fixed-columns-end-drag-scroll.spec.ts` (the strip scrolls, the opposite edge does not).
