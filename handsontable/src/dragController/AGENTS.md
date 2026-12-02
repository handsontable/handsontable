# Drag controller

One `DragController` per grid owns the press, move, and release cycle of every pointer drag, and the one cancel path.
Core creates it next to the shortcut manager and exposes it as `hot._getDragController()` (private). It is not a
plugin, so it has no feature manifest entry.

## Contract

- `press(event, options)` starts a session from a `mousedown`, `pointerdown` or `touchstart`. It returns `null` for a
  non-primary press (mouse `button !== 0`; pointer `!isPrimary` or `button !== 0`) and then leaves a running session
  alone. A primary press while a session runs cancels that session with `'replaced'` first. One session at a time.
- States: pressed, then dragging once the pointer is `threshold` px (`Math.hypot` from the press point, `>=`) away;
  `threshold: 0` starts on the first move. Release while pressed calls `onClick`; after the threshold, `onRelease`.
  The first move past the threshold calls `onStart` and then `onMove`; `onMove` is skipped when `onStart` cancelled.
- Every session settles exactly once. The listeners are removed BEFORE the owner's callback runs, so a callback may
  call `press()` again.
- The event kind follows the press, read from `event.type` (works across realms): mouse tracks `mousemove`/`mouseup`,
  pointer tracks `pointermove`/`pointerup` of its `pointerId`, touch tracks `touchmove`/`touchend` of its
  `Touch.identifier`. Move and release bind on `rootDocument.documentElement` (the target `TableView` uses), and the
  release of mouse and pointer sessions also on every reachable parent frame document.
- `trackMove: false` binds no move or release listener; the owner calls `session.move()` and `session.release()`.
  The cancel triggers stay on.
- `capture: true` (pointer only) captures the pointer on the pressed element (`getComposedEventTargetEl`) when the
  drag starts. A cancel gives the capture back.

## Cancel triggers (`triggers.ts`)

| Trigger | Reason | Note |
|---|---|---|
| `keydown` Escape on `rootDocument`, capture | `escape` | Dragging only; pressed leaves it alone. Stops and prevents the key. |
| `pointercancel` on `rootDocument` | `pointercancel` | Pointer sessions: own `pointerId` only. Mouse sessions: any. |
| `touchcancel` | `pointercancel` | Touch sessions, own identifier. |
| `lostpointercapture` on the captured element | `lostcapture` | Only while captured. |
| `blur` on `rootWindow` (target is the window) | `blur` | |
| `cancel()` / `cancelOwner()` | `api` by default | |
| `beforeLoadData` | `dataReplace` | Core hook. |
| `destroy()` | `destroy` | Core calls it before `view.destroy()`. |

Every cancel also stops DragToScroll (`unlisten()`) when it is enabled and listening.

## Traps

- **The swallowed click.** After a cancel in the dragging state with `escape`, `blur`, `api` or `dataReplace`, the
  next `click` on `rootDocument` is swallowed (capture, one-shot), because the button may still be down and its
  release would finish the gesture. The next `pointerdown`, `mousedown`, `touchstart` or `keydown` ends the wait, so a
  keyboard click is never eaten. `pointercancel`, `lostcapture`, `replaced` and `destroy` swallow nothing: the
  pointer is gone, or a new press already started.
- **`beforeLoadData` order.** Core adds its listener when the controller is created, before the plugins are
  constructed and enabled, so it runs before every plugin's `beforeLoadData` listener that uses the default order
  index. A migrated plugin therefore sees its drag cancelled with `dataReplace` before its own data-replace handler.
- **Escape is not routed through the shortcut manager**: that runs only while the grid listens, and a drag can run
  while it does not.
- **Release order.** Keep move and release on `documentElement`. A plugin migrated from its own `mouseup` listener
  on `documentElement` keeps the same order against the `TableView` listeners there.
- **A pointer session ignores mouse events.** A plugin that presses with `pointerdown` but still listens for
  `mouseup` itself must move that logic into `onRelease`.

Tests: `__tests__/dragController.unit.ts`.
