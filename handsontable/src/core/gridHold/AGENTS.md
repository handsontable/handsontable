# AGENTS.md – the on-hold state (`src/core/gridHold/`)

The on-hold state freezes one grid while heavy work runs: every input except scrolling is dropped, and a spinner
shows in the corner header cell. It is not the Formulas plugin's "evaluation hold", which suspends the engine and
has nothing to do with input.

## What lives here

| File | Owns |
|---|---|
| `gridHold.ts` | `GridHold`: the holder counter, the hooks, the spinner, `aria-busy`, the editor field, `runOnHold()` and `runUserAction()` |
| `inputGuard.ts` | `InputGuard`: the capture listeners and the three rules that decide whether an event is dropped |

`core.ts` creates one `GridHold` per instance and exposes `hold()`, `isOnHold()`, `runOnHold()` and the private
`_runHeavyUserAction()`. The styles are in `src/styles/components/core/_grid-hold.scss`.

## The rule for callers

**User actions raise the hold. Data API methods stay synchronous.** A plugin wraps the handler of a user gesture
(a menu button, a header click, a shortcut) in `hot._runHeavyUserAction(action)`. It never wraps the public
method the gesture ends in: `filter()` and `sort()` called from code return with the work done, as before.

`runUserAction()` runs the action at once when the grid is on hold already, or when rendering or execution is
suspended. Otherwise the action moves to a later frame when one of three things is true: the grid has
`HEAVY_WORK_ROW_COUNT` source rows or more, the caller passes a `cellCount` of `HEAVY_WORK_CELL_COUNT` or more
(a paste or a fill of a large block into a small grid), or the caller passes `isHeavy: true` (the caller
measured the work itself). A caller therefore must not read the result of the action on the next line.

Who calls it:

| User action | Caller | Hint |
|---|---|---|
| Filter and sort from the UI | Filters, ColumnSorting, MultiColumnSorting | none |
| Paste with the keyboard or the browser menu | `CopyPaste#onPaste` | `cellCount` |
| Fill handle drop and double click | `Autofill` | `cellCount` |
| Undo and redo shortcuts | `UndoRedo` | none |
| A menu item flagged `runOnHold: true` | ContextMenu and DropdownMenu, on the menu's `executeCommand` local hook | none |
| An edit of a cell that many formulas read | `BaseEditor#saveValue`, asking `Formulas#_isEditHeavy()` | `isHeavy` |

`CopyPaste#paste()`, `Autofill#fillIn()`, `UndoRedo#undo()`, `UndoRedo#redo()` and the menus' public
`executeCommand()` stay synchronous. `CopyPaste#paste()` builds a `PasteEvent` and calls `onPaste()` with it, and
that is how `onPaste()` tells the API from the user.

A menu item joins by setting `runOnHold: true` in its descriptor (row and column insert and remove, undo, redo,
hide and show rows and columns do). The flag is read by `CommandExecutor#runsOnHold()`.

## Traps

- **No timer runs while synchronous work blocks the browser.** The 150 ms spinner delay (`HOLD_INDICATOR_DELAY`)
  works only for a hold that leaves the browser free, which is `hold()` around asynchronous work. `runOnHold()`
  shows the spinner at once, because a timer set before blocking work fires after it. The row count stands in for
  the delay on user actions: a small grid gets no hold at all.
- **Nothing paints during synchronous work either.** `runOnHold()` waits two animation frames before the work,
  so the frame with the spinner reaches the screen. A hidden tab runs no animation frames, so the wait also ends
  after `PAINT_WAIT_LIMIT`. Capture `hot.rootWindow` before the wait: a grid destroyed between the two frames has
  `rootWindow` set to `null`, and the second `requestAnimationFrame` call then throws.
- **Input made during blocking work arrives after the release.** The browser queues it and dispatches it once
  the work ends, when the hold is already over. The guard drops it by `event.timeStamp`, which is the time the
  input was made: anything at or before the release time is dropped. Do not replace this with a timer.
- **The end of a press that began before the release is dropped too.** A `mouseup`, `click` or `touchend` made
  after the release still belongs to a press the grid never saw. The guard waits for the next trusted press
  event. Events a script dispatches (`isTrusted` false) skip this rule, or a test helper's lone `click` would
  be dropped.
- **`keyup` is not guarded.** The shortcut manager's recorder tracks pressed keys from `keydown` and `keyup`.
  A dropped `keyup` leaves a key recorded as pressed, and every later shortcut then fails to match.
- **Stopping propagation is not enough for keys.** The grid's key listener is on the document, and it runs
  shortcuts of the global contexts and `afterDocumentKeyDown` listeners whatever a context returned. So
  `blocksKeyEvent()` marks the event with the `stopImmediatePropagation` helper from `helpers/dom/event.ts`
  (the recorder checks that flag), `handleEvent` in `core.ts` returns `false`, and `afterKeyDown` returns early
  on `wasBlocked(event)`. Remove one of the three and some key gets through.
- **Never call `preventDefault()` on a touch event.** It cancels the touch scroll, and scrolling stays allowed.
  The touch listeners are passive. `shouldPreventDefault()` also leaves Tab alone, so the focus can leave the
  grid, and keys pressed with Ctrl, Meta or Alt, so browser shortcuts keep working.
- **Hide the corner cell's content with `opacity`, not `visibility`.** The corner cell can hold the browser
  focus (`navigableHeaders`), and an element with `visibility: hidden` loses it. The hold must not move the focus.
- **No `:has()` in the styles** (the `handsontable/no-has-selector` rule). `GridHold` writes a class on the root
  element and one on the corner clone's table, and the selectors use those.
- **The spinner needs the corner cell.** `hasCornerCell()` in `src/utils/cornerCell.ts` (shared with the license
  badge) answers `true` only with row and column headers both on. Without it the hold still freezes the grid and
  sets `aria-busy`, and shows no spinner.
- **Core imports no plugin.** A plugin with a popup closes it from its own `beforeHold` listener (ContextMenu
  and DropdownMenu do). A new popup owner adds the same listener.
- **The editor stays open, except the editor whose save raised the hold.** The hold sets `readOnly` on the open
  editor's field and restores the previous value at the release. It does not close, save or cancel the edit.
  Editors without a text field (select, checkbox, the native date input) are covered by the input guard alone:
  it drops their keys and presses. The one exception is a save that itself runs on hold (`BaseEditor#saveValue`
  on the heavy path): `_runHeavyUserAction()` returns `true` when the action moved to a later frame, and the
  editor then closes at once (`#closeForHeldSave()`), sets `_opened` to `false` and asks the focus manager for
  the highlighted cell, so the user does not look at a frozen field. The editor stays in `WAITING`, the cell
  shows the old value until the write lands, and a value rejected under `allowInvalid: false` opens the editor
  again with the typed text (`#settleAnswer`).
- **A write with a validator lands after the call that made it returns.** `validateCell` runs each validator in a
  microtask, and the write, the render and the column size sampling run from the validator queue's
  `onQueueEmpty`. So `populateFromArray()` and `setDataAtCell()` return with nothing written on typed columns.
  `runUserAction()` therefore keeps the hold while `hot._hasPendingValidation()` answers `true`, and waits on
  `hot._whenValidationSettled(listener)`, which core calls when the pending answer count returns to 0, on
  `loadData()` and on destroy. There is no turn limit and no timer: a validator that answers on a later task
  keeps the grid on hold until it answers, and one that never answers keeps it until `loadData()` or destroy.
- **Work that started before the hold can outlive it, so its owner joins the hold.** AutoColumnSize measures the
  columns in idle tasks after a data load, and one idle chunk on a large grid runs for 100 to 570 ms. A hold
  released between two chunks left the grid free and then blocked it again. `hot._extendHold()` adds a holder
  without the hooks (it inherits the spinner of the present holders) and returns its release, or `null` when
  the grid is not on hold. AutoColumnSize calls it from `afterHold` when a sweep is in progress and when a
  sweep starts during a hold, and releases it when the sweep ends or is cancelled. A new owner of deferred
  work does the same. The cost: a hold that joins a sweep lasts as long as the sweep.
- **A drag session is settled before its release handler runs.** The fill handle's `mouseup` handler starts the
  hold, and the `cancel('api')` the hold sends to open drags is then a no-op, so the fill is not undone.
- **A press outside the grid must not deselect during a hold.** Both outside-click paths in `tableView.ts` return
  early while `isOnHold()` is `true`. Without that, a click on the page closed the open editor and dropped the
  selection, and the action that held the grid finished on another selection.
- **An editor save that moves to a later frame checks the editor again.** `BaseEditor#saveValue` leaves the
  editor in `WAITING` and saves from the held action only while the editor still waits and the grid exists.
- **Popup owners.** ContextMenu, DropdownMenu and SheetsBar close their menus from `beforeHold`. Comments keeps
  its editor open and makes its field read-only until `afterRelease`. Dialog, Notification, Loading and
  EmptyDataState are not closed: they are not user input in progress, and the guard drops presses on them.

## Tests

- `__tests__/inputGuard.unit.ts`, `__tests__/gridHold.unit.ts` – the rules above, in jsdom.
- `__tests__/userActions.unit.ts` – the menus closing, a flagged menu command on the user path and on the API
  path, the data API staying synchronous, `Formulas#_isEditHeavy()`, the comment editor, and the editor of a
  save that runs on hold (closed at hold start, saved once, opened again on a rejected value).
- `tests/e2e/grid-hold-actions.spec.ts` – paste, the undo shortcut, a row insert from the menu, a formula edit
  above and below the threshold, the closed editor and the focus of an edit saved on hold, a column size sweep
  that a hold joins (the fixture's `autosize` mode), the editors without a text field, an outside click, wheel
  scrolling, the spinner's styles. Headless Chromium has overlay scrollbars of width 0, so no test drags a scrollbar thumb.
- `tests/e2e/grid-hold.spec.ts` (page object `tests/fixtures/pages/GridHoldPage.ts`, fixture
  `tests/fixtures/demo/grid-hold.html`) – keys and clicks dropped, Tab leaving the grid, the read-only editor,
  a key pressed during blocking work, and filter and sort running on hold. The fixture has 12,000 rows because
  a user action runs on hold only from `HEAVY_WORK_ROW_COUNT` rows.
