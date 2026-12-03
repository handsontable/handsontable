# Drag controller

One `DragController` per grid owns the press, move, and release cycle of every pointer drag, and the one cancel path.
Core creates it next to the shortcut manager and exposes it as `hot._getDragController()` (private). It is not a
plugin, so it has no feature manifest entry.

## Contract

- `press(event, options)` starts a session from a `mousedown`, `pointerdown` or `touchstart`. It returns `null` for a
  non-primary press (mouse `button !== 0`; pointer `!isPrimary` or `button !== 0`) and then leaves a running session
  alone. A primary press while a session runs cancels that session with `'replaced'` first. One session at a time.
- States: pressed, then dragging once the pointer passes `threshold`. A number is a distance (`Math.hypot` from
  the press point, `>=`); `0` starts on the first move. A function `(dx, dy) => boolean` gets the distance from the
  press point on each axis in client px, runs for every move while pressed, and may cancel the session (the move
  then starts nothing). Use it for a per-axis rule: the move plugins pass `isPastPointerDragTolerance`
  (`helpers/dom/event.ts`, more than 3 px on either axis), the sheet tab drag an x-only rule that also times its
  long press. Release while pressed calls `onClick`; after the threshold, `onRelease`.
  The first move past the threshold calls `onStart` and then `onMove`; `onMove` is skipped when `onStart` cancelled.
  `onPressMove` (optional) gets every move while pressed that did not pass the threshold, after the threshold check,
  so not when a threshold function cancelled the session, never once the drag started, and never after a cancel. The
  move plugins pass it so the guideline follows the pointer from the press while the threshold still decides whether
  the release is a move.
- Every session settles exactly once. The listeners are removed BEFORE the owner's callback runs, so a callback may
  call `press()` again. When an `onCancel('replaced')` does that, the session it pressed runs and the outer
  `press()` returns `null`: two sessions never run at once. Pinned by "should keep the session a "replaced" callback
  pressed" and "should start the session a release callback presses".
- `escapeCancelsPress: true` makes Escape cancel the session in the pressed state too, for an owner that shows its
  drag UI at press time (MoveCells, the freeze bar). `stopEscapePropagation: true` also stops the Escape that
  cancels (the freeze bar only, as its own listener did before the controller).
- The event kind follows the press, read from `event.type` (works across realms): mouse tracks `mousemove`/`mouseup`,
  pointer tracks `pointermove`/`pointerup` of its `pointerId`, touch tracks `touchmove`/`touchend` of its
  `Touch.identifier`. **The move and release listeners on `rootDocument.documentElement` are permanent**: the
  constructor adds all six (`mousemove`/`mouseup`, `pointermove`/`pointerup`, `touchmove`/`touchend`) once, and
  each passes the event to the running session only when that session tracks moves and its kind matches. Idle,
  they do nothing. The release of mouse and pointer sessions also binds per session on every reachable parent
  frame document.
- `trackMove: false` binds no move or release listener; the owner calls `session.move()` and `session.release()`.
  The cancel triggers stay on.
- `capture: true` (pointer only) captures the pointer on the pressed element (`getComposedEventTargetEl`) when the
  drag starts. A cancel gives the capture back.

## Cancel triggers (`triggers.ts`)

| Trigger | Reason | Note |
|---|---|---|
| `keydown` Escape on `rootWindow`, capture | `escape` | Dragging only, unless `escapeCancelsPress`. `preventDefault()`; `stopPropagation()` only with `stopEscapePropagation`. |
| `contextmenu` on `rootDocument`, capture | `contextmenu` | Mouse input only (a mouse session, or a pointer session of a mouse pointer); pressed and dragging. Neither prevented nor stopped. |
| `pointercancel` on `rootDocument`, capture | `pointercancel` | Pointer sessions: own `pointerId` only. Mouse sessions: `pointerType === 'mouse'` only. Touch sessions: not bound. |
| `touchcancel` on `rootDocument`, capture | `pointercancel` | Touch sessions only, own identifier. |
| `lostpointercapture` on the captured element | `lostcapture` | Only while captured, and only when the event's target is that element (a child's capture bubbles up to it). |
| `blur` on `rootWindow` (target is the window) | `blur` | |
| `cancel()` / `cancelOwner()` | `api` by default | |
| `beforeLoadData` | `dataReplace` | Core hook. |
| `destroy()` | `destroy` | Core calls it before `view.destroy()`. |

Every cancel except `replaced` also stops DragToScroll (`unlisten()`) when it is enabled and listening. A
`replaced` cancel runs inside the next `press()`, and a plugin that presses in the same `mousedown` (autofill and
DragToScroll both answer `afterOnCellCornerMouseDown`) may have just armed it.

## Traps

- **The swallowed click.** After a cancel in the dragging state with `escape`, `blur`, `api` or `dataReplace`, the
  next `click` on `rootDocument` is swallowed (capture, one-shot), because the button may still be down and its
  release would finish the gesture. The next `pointerdown`, `mousedown`, `touchstart` or `keydown` (not an
  autorepeat, and not Shift, Control, Alt, AltGraph or Meta alone, so a held Escape or a modifier pressed before the
  release keeps the wait; pinned by "should keep the wait through …"), a `focusin`
  outside the grid (its root wrapper, root element and portal), and the first `mousemove` or `pointermove` with
  `buttons === 0`, end the wait with no timer, so a keyboard or assistive technology click is never eaten and a
  release the page never saw (Alt+Tab, release in another app) does not leave the wait open: the pointer coming back
  with no button down ends it. A `focusin` inside the grid does not end it, because the grid moves the focus itself
  after a cancel (the sheets bar focuses a tab once a data load re-renders the strip). After a `blur` cancel no
  `focusin` ends it, because the window getting the focus back fires one before the release. Pinned by "should keep
  the wait through a focusin inside …" and the two focus cases in `plugins/sheetsBar/__tests__/tabDrag.unit.js`. No move happens between a `mouseup` and its
  `click`, so the click right after the release is still swallowed. `pointercancel`, `lostcapture`, `replaced` and
  `destroy` swallow nothing: the pointer is gone, or a new press already started. Neither does a session a newer
  primary press superseded (the hold rule below): the next click belongs to that press, and when its owner skips
  `press()` (propagation stopped) nothing else would end the wait.
- **The rest of a cancelled press does nothing.** After a cancel with `escape`, `blur`, `api`, `contextmenu` or
  `dataReplace`, in the pressed or the dragging state, the button can still be down, so the controller holds the
  press as cancelled: `isPressCancelled()` is `true` until the release of that same input (the `mouseup` that
  leaves the primary button up, so a right release on top of a held left one does not end it; the `pointerup` of
  its `pointerId`; the `touchend` of its identifier) on the permanent listeners, or until the next primary press.
  A capture listener on `rootDocument` for `mousedown`, `pointerdown` and `touchstart` ends the hold before any
  grid listener runs. `pointercancel`, `lostcapture`, `replaced` and `destroy` hold nothing. A cancel of a session
  that a newer primary press of the same input kind arrived after holds nothing either: a plugin ending a leftover
  session from that press's `mousedown` (ManualRowMove cancels with `api` there) would otherwise block the new
  press. The same kind only, because one physical press fires `pointerdown` and then `mousedown`. `TableView`
  reads it: `onCellMouseOver` and `onCellMouseOverOutside` grow no range (cell or header) while it is `true`,
  and the release still runs its normal `mouseup` logic. Without it, a row or column move cancelled with Escape
  left TableView's `#mouseDown` set by the header press, and the held pointer grew a selection over the cells.
  The other drags need no reader: autofill and DragToScroll act on mouseover only while their own session runs.
  A release in a parent frame does not end the hold; the next press does. Pinned by "the rest of a cancelled
  press" in the unit tests and by the pointer sweep after every cancel in `tests/e2e/drag-cancel.spec.ts`.
- **The context menu ends a mouse drag, not a touch or pen one.** The native menu takes the Escape and the release,
  so a drag left running would follow the pointer with no button down. The cancel runs in the capture phase, before
  the target's own `contextmenu` listener, so a menu that opens there (the sheet bar's tab menu, the grid's context
  menu) sees the session already gone: its owner must not read the press state at that point to tell a pointer from
  the keyboard (the sheet bar reads `event.buttons` and `getMouseEventTouchOrigin()` for that). A finger or a pen
  raises `contextmenu` for a long press inside the gesture, so those sessions do not bind it. `contextmenu` swallows
  no click: the button is up once the menu closes. In Chromium a right press on a grid cell or header already ends
  the range selection drag (`'replaced'`) and the header move drags (`'api'`) in its `mousedown`, before
  `contextmenu`.
- **`beforeLoadData` order.** Core adds its listener when the controller is created, before the plugins are
  constructed and enabled, so it runs before every plugin's `beforeLoadData` listener that uses the default order
  index. A migrated plugin therefore sees its drag cancelled with `dataReplace` before its own data-replace handler.
- **A `dataReplace` cancel runs with no data.** `replaceData()` destroys the `DataMap` before it fires
  `beforeLoadData`, so an `onCancel` that reads rows, or fires a hook whose listeners do, throws there. TableView's
  range selection drag therefore leaves the selection in progress on `dataReplace` (its release or the next `keyup`
  finishes it), because `Selection#finish()` fires `afterSelectionEnd` and CopyPaste counts the rows in it. It is
  not rare: a header click on a `dataProvider` grid sorts in `afterOnCellMouseUp` on the holder, the fetch
  resolves in the microtask checkpoint after that listener, and the data loads before the same `mouseup` reaches
  `documentElement` to release the press. Pinned by "should finish the range selection after the data load that
  cancelled its drag".
- **Escape is not routed through the shortcut manager**: that runs only while the grid listens, and a drag can run
  while it does not. It is read on the window in the capture phase, before every document listener, so a host
  document capture listener that calls `stopImmediatePropagation()` cannot keep a drag alive. Do not move it to the
  document. Pinned by "should cancel on Escape when a document capture listener stops its immediate propagation".
- **Escape is prevented, not stopped, unless the owner asks.** A page listener on the document still sees it with
  `defaultPrevented === true` (`tests/e2e/sheets-bar-tab-drag-escape.spec.ts`). The grid shortcut context has no
  Escape, and the sheets bar's Escape shortcut reads the strip's dragging flag, which the cancel has cleared. The
  freeze bar passes `stopEscapePropagation`, because the press focuses its separator, whose own Escape hands the focus
  back to the grid, and because its own listener stopped that key before the controller, so a modal around the
  grid stays open.
- **Release order.** Core creates the controller in the `Core` constructor, before `beforeInit` enables the plugins
  and before `new TableView()`, so its permanent `documentElement` listeners run before every plugin's and
  `TableView`'s there (`tableView.ts`, the `documentElement` `mouseup` that unlistens and finishes the selection). A
  migrated `onRelease` therefore runs before `TableView`, as the plugins' own listeners added on enable did. It also
  runs before a plugin listener that is not migrated (ColumnSorting's `mouseup`), where the plugin order used to
  decide. Do not bind move or release per session again: a listener added at press time runs after `TableView`.
  Pinned by "should release the drag before the TableView release listener runs".
- **A touch tap on the fill handle.** Walkontable defers a touch press to `touchend` (`onTouchEnd` replays the
  `touchstart` into `onMouseDown`, to tell a tap from a scroll), so autofill presses from inside the `touchend`
  dispatch on the holder. That same `touchend` reaches the permanent listener on `documentElement` afterwards and
  ends the session as a click. Pinned by `plugins/autofill/__tests__/cornerTouchTap.unit.js`.
- **A pointer session ignores mouse events.** A plugin that presses with `pointerdown` but still listens for
  `mouseup` itself must move that logic into `onRelease`.

Tests: `__tests__/dragController.unit.ts`.
