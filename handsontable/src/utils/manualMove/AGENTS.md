# manualMove — moving columns and rows without a drag

This is **not a plugin**: it is the code `../../plugins/manualColumnMove/` and `../../plugins/manualRowMove/` share
to move columns and rows without dragging (WCAG 2.1.1 and 2.5.7). Read this before touching either plugin's
keyboard move or its menu items.

- `keyboardMove.ts` — `KeyboardMove`: the keyboard move (`Ctrl`/`Cmd`+`Alt`+`G`, the arrow keys, `Enter`,
  `Escape`), the one-place step the menu items call, the selection that follows the block, and the polite
  announcements. `COLUMN_MOVE_AXIS` and `ROW_MOVE_AXIS` say which axis it moves.
- `stepMove.ts` — the pure step math (`getStepDropIndex()`, `getAllowedStepDropIndex()`, `getRestoreDropIndex()`),
  unit-tested in `__tests__/`.
- `menuItems.ts` — the `move_column_left`, `move_column_right`, `move_row_up` and `move_row_down` items.

## What it owns, and what it does not

The mover owns the mode state, the shortcuts, the undo step of a keyboard move and the menu items. It never writes
an index map: every step is one call of the plugin's `dragColumns()` / `dragRows()` (the `MoveOwner` the plugin
passes in), so the hooks and `isMovePossible()` (trimmed bounds, the `fixedColumnsEnd` band) are the drag's. The
plugins own the cancel paths, as they do for a drag.

The keyboard move is not a session of the grid's drag controller (`../../dragController/AGENTS.md`), so none of the
controller's cancels reach it: the plugins cancel the mover themselves, next to `cancelOwner(this)`. The row plugin
listens to `beforeLoadData` for it (core cancels a pointer drag there with `dataReplace`), and the column plugin
cancels it on the `'init'` column sequence change, as it cancels a drag. A `loadData()` with a selection also
re-lays the selection, which ends the mode through `onSelectionChange`, so `tests/e2e/manual-move-keyboard.spec.ts`
pins that a load ends the move, not which of the two paths did it.

The menu items, the shortcut and the mover stay as they are while the menus move to semantic DOM: they talk to the
menu library only through `registerMenuEntries()` and item objects (`../menu/AGENTS.md`), and the spec reads the
menus through `tests/fixtures/pages/MenuPage.ts`.

## The traps

- **A keyboard move is one undo step, and `Escape` records none.** `start()` opens an operation and holds it
  (`scope.hold()`, as the resize press does), every arrow step runs inside it (`#runInStep()`), and `#finish()`
  releases it: on `Enter`, on any other key, on a selection change, and on `cancel()`. `Escape` moves the block back
  inside the same transaction, and UndoRedo does not record a transaction that changed nothing. One step per press
  left three undo steps behind `Escape` that cancelled out. Known limit: with `customBorders` on, `Escape` still leaves
  a step that changes nothing, because CustomBorders records its state as a version that every move raises, the move
  back included. Do not drop the raise on a move: undoing a real move rebuilds the borders only when the version
  differs. NestedRows has the same limit for a row move: it records versions of the tree and the cell meta shifts. The
  keyboard shortcuts guide names both. A menu step is not inside a keyboard move, so it is one undo
  step of its own.
- **The undo step is described in `#finish()`, through the hold.** Each arrow step runs one level down in the
  transaction (`resume()` adds a level and `drag*()` opens its own operation inside), where `describe()` is
  ignored, so the step carried no `columns`/`finalColumnIndex` and an undo or redo left the selection where it was.
  `#finish()` calls `hold.resume(() => scope.describe(axis.describeMove(origin indexes, current start)))` before
  `release()`, which runs at the top of the transaction. The current start is mover state (`#currentStart`,
  written by `#moveTo()`), not read from the selection: the move often ends on a selection change.
- **`dispose()` (a plugin's `destroy()`) records the move, without an announcement.** It releases the hold, so a
  plugin destroyed in the middle of a move leaves an undo step that puts the tracks back. Inside `hot.destroy()`
  core's `operationScope.destroy()` runs first and empties the stack, so the release records nothing and throws
  nothing there.
- **The end is announced (`MANUAL_MOVE_FINISHED`) and shown.** `#finish()` announces it on `Enter`, on a selection
  change, on another key and on `cancel()`; `Escape` announces `Canceled.`, or `MANUAL_MOVE_REFUSED` when a
  `before*Move` hook refused the move back (the block stays and the move is recorded there). While the mode runs the
  grid's root carries `on-keyboard-moving--columns` or `--rows` (`MoveAxis#keyboardMovingClassName`), and the move
  plugins' stylesheets outline the highlighted headers with `currentcolor`, the header's text color. Not with
  `--ht-move-indicator-color`: that is the accent color on `main` and `horizon`, which fills a selected header, so the
  outline of a row move was invisible there. An outline, not a shadow, so it stays in forced colors mode.
  `tests/e2e/manual-move-keyboard-cue.spec.ts` pins it and its 3:1 contrast on every theme, light and dark.
- **Any key that is not the mode's own ends the mode** (`onBeforeKeyDown`, registered on `beforeKeyDown`): the
  arrows of the axis, `Enter` and `Escape` pressed with no modifier, the modifiers alone and the starting chord keep
  it (`#isModeKey()`). A mode key with a modifier is another key: `Ctrl`/`Cmd`+`Enter` fills the selection, and while
  it kept the mode the fill was written in the middle of the move. Without the rule, a letter
  opened the editor, `Escape` closed it without changing the selection, and the next arrow moved the column instead
  of the selection. `Ctrl`/`Cmd`+`Alt`+`R` ends it the same way, so the move and the keyboard resize never run
  together. The starting chord pressed during a move is claimed by its shortcut (`runOnlyIf` is true while the mode
  runs) and does nothing: ending the move there and starting another left two undo steps and two start
  announcements. `isStartChord()` reads the letter through `normalizeEventKey()`, because `event.key` is what the
  layout typed (`©` for `Option`+`G`).
- **A step the plugin refuses fires no hook and is announced.** `#getPossibleStep()` asks `isMovePossible()` before
  `drag*()`, so pressing an arrow into the `fixedColumnsEnd` band does not fire a pair of hooks with
  `movePossible: false` on each press, and the menu item is disabled for the same reason. A keyboard step that could
  not move because of the edge or the band announces `MANUAL_MOVE_BLOCKED`.
- **A step a `before*Move` hook refuses announces `MANUAL_MOVE_REFUSED`, from the keyboard and from a menu item.** It
  is not an edge, so the "cannot move further" phrase was wrong for it. The hook answers only when the move runs, so
  the menu item of such a step stays enabled: asking the hook to decide `disabled` would fire it on every menu open.
- **Anything else that opens a transaction ends the mode first, and the move is recorded.** A move changes index maps
  only, which are in UndoRedo's snapshot and not in the journal, so UndoRedo does not see the held move as a join
  host (`#findHost()`): the next transaction to open, even an empty `batch()`, moved `#lastState` past the move, and
  the move ended up in no undo step. `start()` therefore takes the hold with `scope.hold(() => this.#finish())`, and
  `OperationScope#enter()` runs that callback before the other transaction opens. Do not replace it with
  `beforeChange` or the row and column hooks: they run after the transaction opened, which is too late, and they miss
  a hide, a sort and a `batch()`. A change a move hook makes during a step runs inside the move and stays in it. The
  grid's own measurements (`_batchExecutionWithoutHooks()`) go through `runBookkeeping()`, which joins the held move:
  otherwise AutoColumnSize measuring a column after a step ended the move.
- **A move hook that throws ends the mode.** An `after*Move` listener throws once the order has changed, so `#moveTo()`
  still draws that order and moves the selection and `#currentStart` with the block; without it the grid showed the old
  order, the next arrow moved another column, and a redo selected the wrong one. `#runInStep()` catches the error inside the hold, ends the move and throws it again: an
  error that leaves `hold.resume()` settles the transaction at once, and the rest of the move became a second undo step.
  `Escape` ends through `#finishCanceled()` there too, so it announces the cancel and not `Move finished.`.
  Bookkeeping that throws inside the held step does not settle it (`runBookkeeping()`).
- **The labels and the start announcement have a plural.** The four item phrases and the two `*_STARTED` phrases are
  `[singular, plural]` pairs, and `getPluralForm()` picks by the size of the selected block.
- **Every step goes through `drag*()`, not `move*()`.** `drag*()` converts the drop index with `countFinalIndex()`
  and calls `move*()`, so it is one pair of hooks, and the hooks get the drop index a pointer drop would give.
- **With NestedRows, the row moves go through the tree** (`MoveOwner#getTree()`, the `TreeMoves` type; the only
  implementation is `../../plugins/nestedRows/utils/rowMoveController.ts`). Its `beforeRowMove` listener moves the
  rows itself and returns `false`, so `dragRows()` answers `false` for a move that was made. Five things follow:
  - `run(drag)` tells a made move from a refused one, and `hasMoved()` tells it when a listener threw.
  - `canMove()` and `canDrop()` answer before the move, so the menu items of a parent or a top-level row are
    disabled. `getAllowedStepDropIndex()` walks past a refused drop: a step skips a collapsed parent, where a pointer
    drop puts the row inside it and out of sight. `getStepDropIndex()` then corrects the drop index that was found,
    when hidden rows sit in front of it.
  - The tree keeps the selection on the moved rows, so `#followSelection()` lays it again with no shift. It must not
    add the distance, or the selection ends up that far below the rows.
  - Expanding and collapsing the parents during a move can drop the selection for a moment. `isRewriting()` keeps
    `onSelectionChange` and `onGridLeft` from ending the mode then.
  - A visual index does not name a place in a tree: the same index can belong to another parent. "Is the block where
    it started" and the way back of `Escape` go through `captureOrigin()`, never through `getRestoreDropIndex()`.
  - What `captureOrigin()` returns is plain data, and `isAtOrigin()` and `restore()` are asked of the CURRENT
    `getTree()`. Every `updateSettings()` that carries `nestedRows` builds a new data manager and a new controller, and
    a wrapper sends it on each render, so an origin that closed over the old ones left the row under the wrong parent.
- **A step passes the nearest visible index, and lands where a pointer drop would.** Hidden indexes in between are
  stepped over. The index after the passed one comes from the plugin (`dropIndexAfter()`): the column plugin steps
  over the hidden columns after it, the row plugin asks `getLowerHalfDropIndex()`, with its band and merged-cell
  exceptions. Do not compute it here, or the keyboard and the drag disagree.
- **The axis length is the drawn one** (`countCols()` / `countRows()`), not `getNotTrimmedIndexesLength()`:
  `maxCols` and `maxRows` cap the drawn tracks without trimming or hiding the rest, and a step into them made the
  block vanish from the grid, which a pointer drop cannot do. The plugin's `dropIndexAfter()` walks past hidden
  indexes without knowing where `maxCols` or `maxRows` ends the axis, so `getStepDropIndex()` clamps its answer to
  the drawn length (`__tests__/stepMove.unit.ts`).
- **`moveColumns()` and `moveRows()` leave the render to the caller**, so `#moveTo()` renders before it lays the
  selection on the moved block, as `#onMouseUp()` does.
- **The mover's own selection does not end the mode.** `afterSelection` ends it (`onSelectionChange`), so
  `#followSelection()` sets `#relaying` around its own `selectColumns()` / `selectRows()` / `selectCell()`. A
  header selection is re-laid with `selectColumns()` / `selectRows()`, because `selectCell()` refuses a range that
  holds headers and is not a single header. A selection that `updateData()` lays again (source `'updateData'`,
  `selection.getSelectionSource()`) does not end it either: the React and Angular wrappers send `data` on every
  render, so an app that keeps the order in its state ended the move after the first step. A plugin that lays the
  selection again because of the update marks the same source (NestedRows does, after it collapses the parents again).
- **A cleared selection and a grid that lost the keyboard end the mode** (`onGridLeft`, on `afterDeselect` and
  `afterUnlisten`). Neither fires `afterSelection` or a key, so the move stayed on with its undo hold open, and the
  next undo step of an unrelated edit joined it. A menu that opens ends it too (`onGridLeft` on `beforeContextMenuShow`
  and `beforeDropdownMenuShow`): since 20.0 a menu runs its keys in the grid's own shortcut manager, so the grid keeps
  listening and no `afterUnlisten` fires, and the next arrow key after the menu closed moved the block. Pinned by
  `__tests__/menuOpen.unit.js`.
- **No keyboard move starts while a header press is held.** `canMove()` asks the drag controller
  (`isPressed(this)`): the indexes the drag's release moves are the ones it pressed, and a keyboard move between the
  press and the release would make the release move other tracks.
- **One selection never starts both moves.** `ownsSelection()` splits them as the keyboard resize does
  (`isRowSelection()` in `../manualResize/axis.ts`): whole rows or a row header move rows, anything else moves
  columns. The menu items use the same rule to hide the other axis's items.
- **The chord starts nothing with `AltGr` held, or when no step is possible.** Windows reports `AltGr` as
  `Ctrl`+`Alt`, and `AltGr`+`G` types a character on some layouts (`]` on the Croatian, Slovenian and Hungarian
  ones), so `runOnlyIf` skips an event whose `getModifierState('AltGraph')` is true. It also asks `#canStart()`:
  a block that cannot move either way (`Ctrl`+`A` selects every row, which reads as a row selection) leaves the key
  to the grid instead of starting a mode whose every arrow is refused.
- **Shortcut traps, copied from the keyboard resize** (`../manualResize/AGENTS.md`): every callback returns `false`,
  `Enter` sits before `EDITOR_EDIT_GROUP`, and the starting chord is a letter, so it needs `stopPropagation` or the
  grid takes it as the start of an edit. `Control/Meta` is Cmd on macOS, so a test presses `ControlOrMeta+Alt+g`.
- **The update cycle keeps the mode.** The wrappers send the plugin option on every render, and `updatePlugin()`
  runs `disablePlugin(); enablePlugin();` with `#restarting` set, so the plugins call `cancel()` only on a real
  disable. `unregisterShortcuts()` never ends the mode by itself. `updatePlugin()` also skips
  `moveBySettingsOrLoad()` while the mode runs (`isActive()`): an array option replayed under the move moved the
  tracks, and `Escape` then put the block back into that order instead of the start.
- **The menu items join the default context menu, and the column menu only when listed.** The context menu
  entries use `inDefaults: true` for both axes; that is a visible change for every grid with `contextMenu: true` and
  a move plugin on: migration guide 19.0 to 20.0, step 22, and the codemod rule `20.0.0/move-menu-items-in-defaults`.
  The column menu's entries are `inDefaults: false` (the `utils/menu/AGENTS.md` rule for a plugin new to that menu),
  so `move_column_left` and `move_column_right` show there only when the `dropdownMenu` list names them; they keep
  `AFTER_FILTERS_ORDER_INDEX` for a listed menu. A context menu listener in the settings removes the items only
  until the plugin restarts: `updatePlugin()` adds the plugin's hooks again at the end of the list, after the
  settings listener. The guide's recipe is `hot.addHook('afterContextMenuDefaultOptions', fn, 2)`, which runs after
  the plugins' listeners, also after a restart or a disable and enable; the keyboard spec pins it. Do not move the
  menu entries to order index `-1` to make a settings listener work: they would land before Copy and Cut.
- **The labels name screen sides.** "Move column left" moves toward the higher visual indexes in a right-to-left
  grid, and the arrow keys act in the direction they point (`COLUMN_MOVE_AXIS.getArrowKeys()`).

## Where to look next

- The plugins: `../../plugins/manualColumnMove/AGENTS.md`, `../../plugins/manualRowMove/AGENTS.md`.
- The pattern it copies: `../manualResize/AGENTS.md` ("Resizing without a drag").
- Registering menu items: `../menu/AGENTS.md`.

## Testing

- `npm run test:unit --prefix handsontable -- --testPathPattern=manualMove`
- `cd tests && npx playwright test --project=e2e-main e2e/manual-move-keyboard.spec.ts`
- The visible cue, on every theme: `cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/manual-move-keyboard-cue.spec.ts`
- The pointer check's `column-move` and `row-move` entries in `tests/a11y/checks/drag-operations.mjs`
  (`A11Y_CHECKS=pointer npm --prefix tests run test:a11y-checks`).
