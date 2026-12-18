# Comments plugin — per-cell notes and their tooltip editor

The `comments` plugin stores a note on a cell and shows a floating editor for it. Read this before touching
`comments.ts`, `commentEditor.ts`, `editorResizeObserver.ts`, `viewport.ts`, `utils.ts`
or anything in `contextMenuItem/`. The pointer, the hover clock, Escape, the selection, the scrolls and the
placement of the comment belong to the cell popup controller (`../../utils/ui/popup/cellPopupController.ts`, read
`../../utils/ui/AGENTS.md`): `comments.ts` is one of its members.

## A comment is cell meta, under a nested key

```
cellMeta.comment = { value: string, style?: { width, height }, readOnly?: boolean }
```

The key names are exported constants — `META_COMMENT`, `META_COMMENT_VALUE`, `META_STYLE`, `META_READONLY`.
Use them; the nesting is what makes `getCommentMeta(row, col, key)` and `updateCommentMeta()` necessary
instead of a flat `getCellMeta().comment`.

Removing a comment is `setCellMeta(row, col, META_COMMENT, undefined)`, not `delete`.

`getCommentMeta()` answers `undefined` for a negative row or column (a header), and reads through
`getCellMetaTransient()` because it only probes. `getComment()` and `getCommentAtCell()` go through it, so
they soft-fail for a header. Keep that guard in this plugin: `Core#getCellMeta()` still asserts an unsigned
index on purpose. What else a header does:

- `show()` and `showAtCell()` return `false` before they read any meta.
- The editor's focus handler and `#refreshEditorContent()` return early (or hide) for a range on a header. Without
  that, a focus switches the shortcut context to `plugin:comments` and the blur's save throws before the
  context goes back to `grid`, leaving the grid shortcuts dead.
- The write side throws on purpose, a write to a header being a caller bug: `setCommentAtCell()`,
  `setComment()`, `updateCommentMeta()`, `removeCommentAtCell()`. So does `refreshEditor()`, which reads the raw
  `getCellMeta()` and is only reached for a cell.

A row or column past the last one is not guarded: it still reaches `getCellMeta()` and is read as a physical
index, as it was before.

Because the value lives in cell meta, a comment travels with the record through sorts and moves, and a
sparse object data source needs no special handling (that was DEV-1718).

## A comment menu item's `disabled()` judges the cells its `callback()` acts on

"Delete comment" and "Read-only comment" act on every cell of the active selection range
(`range.forAll`) that holds a comment. Past the guards both items share (a header highlight, select-all,
nothing rendered), each is disabled when no cell in that range holds one:
`checkSelectionConsistency([range], hasCommentAtCell)`. The guards win: select-all keeps both items
disabled even over cells with comments. A highlight-only check greys out an item that would still have
acted on the rest of the range, and no check at all left "Delete comment" enabled on a cell without a
comment, where its click wrote `comment: undefined` meta (DEV-263).

**`disabled()` and the click must count the same cells.** Both items use `hasCommentAtCell()` /
`hasCommentInMeta()` from `utils.ts` in both places: a value is required, a hidden cell under a merged
block is skipped, and the read is transient, because the walk runs on every menu draw. So a click writes
nothing to a cell without a comment (no meta write, no undo entry), and a comment on a hidden cell is never
deleted or toggled from the menu - it is invisible, and counting it in the click but not in `disabled()`
greyed out an item that would still have deleted it. "Add comment" / "Edit comment" is the exception: it
looks at the highlighted cell only, through `plugin.getCommentAtCell()`, which does not skip hidden cells.

The `META_*` keys and `CommentObject` live in `constants.ts`, so `utils.ts` and the items do not import
`comments.ts` (which imports them). `comments.ts` re-exports them, and that stays the public path.

The menu renderer (`../../utils/menu/menu/menuItemRenderer.ts`) calls `isItemDisabled()` once per render,
because these callbacks walk the whole range: a column selected from its header on a 100k-row grid with no
comment is a full walk on every call.

## Shadow DOM: the controller binds the pointer handlers twice, and the dedupe is required

A shadow-hosted grid gets its pointer events **twice** — once inside the shadow tree, once on the
document — and the two listeners never see the same element. The in-tree listener gets the real cell; the
document listener gets the *retargeted shadow host*. That is intrinsic to event retargeting, not specific to
a sandboxed host.

The binding is the controller's, not this plugin's (`#listen()` and `#once()` in
`../../utils/ui/popup/cellPopupController.ts`). Left undeduped, one hover shows the comment from the shadow-root
listener and then hides it from the document listener, and the comment never appears at all (#8624 / DEV-2596). So:

- **An event runs once.** `#once()` records each handled event in a `WeakSet`. The shadow-root listener runs first
  (the event reaches the `ShadowRoot` before it crosses to the host), so it wins for anything inside the grid, and
  the document listener keeps handling only what never entered the shadow tree.
- **Everything hangs off one gate.** `isShadowRoot()` recognizes a native shadow root — a
  `DOCUMENT_FRAGMENT_NODE` carrying a `host`. A host whose *synthetic* root does not match that shape leaves the
  document as the only target, and the grid behaves exactly as it did before the fix. The Playwright fixture mounts
  a native shadow root, so the gate's false side is **not covered by tests** — change it carefully.
- **The plugin binds no pointer listener on the grid.** Its own `mouseup` on the document (`registerListeners()`)
  reads nothing from the event's target, so it needs no second binding.

Grid-wide shadow-DOM rules (`getDeepActiveElement()`, `getShadowHostChain()`, `composedPath()`) are in the
core-package `../../../AGENTS.md`.

## The size cap must run BEFORE `observeSize()`

The controller's placement caps the editor to the grid or the window (`computeCellPopupPosition()` returns
`maxWidth` and `maxHeight`, which reach `#writeEditor()`). The `setSize` that applies the cap **must** happen
before `observeSize()`, which records the size the placement gave the editor: `EditorResizeObserver` ignores a report of that size (the observer's initial call, or
the placement's own write) and reports any other size, which `#onEditorResize()` saves. In the other order the
capped size is saved to the cell meta and overwrites the size the user had chosen.

`EditorResizeObserver#observe()` observes the textarea once, until `unobserve()` (`hide()`). A second `observe()`
only records the new placed size: observing again delivers no initial call (a flag set for one swallowed the
next real resize, so a keyboard resize after a selection reopened the comment was never saved), and observing
the textarea inside the controller's follower `ResizeObserver` callback raised the browser's
`ResizeObserver loop completed with undelivered notifications`. Pinned by `__tests__/editorResizeObserver.unit.ts`,
`tests/e2e/comments-editor-resize-alternatives.spec.ts` and `tests/e2e/popup-follow-reflow.spec.ts`.

## The controller shows and hides the comment; the plugin is one of its members

**The controller decides, not this plugin** (`../../utils/ui/popup/cellPopupController.ts`,
`../../utils/ui/AGENTS.md`). `enablePlugin()` adds the comment to it (`addCellPopup()`, rank `comment`) and keeps the
handle (`#handle`). The controller shows and hides the comment together with the error popup of the cell, in one
task. The plugin answers for what only the comment knows:

- `hasContent()`: the cell holds a comment with a value (`getCommentAtCell()`). `onHiddenCell` is `'anchor'`
  and `keepsMinHeight` is `false`: a comment alone in a cramped window shrinks to the room left
  (the placement fixtures' `cramped` spot pins it), and its two-line `minHeight` counts only under the error popup. `hoverDelay()` is `displayDelay`, read on each hover, so `updatePlugin()` needs no code for it.
- `open()` and `close()`: the range moves to the cell and the editor takes its text and name (`#openEditor()`);
  `#closeEditor()` cancels a resize mode and hides the editor.
- `measure()` and `write()`: `#measureEditor()` and `#writeEditor()` (see "Editor positioning").
- `refresh()` and `beforeUndoRedo()`: `#refreshEditorContent()` and `#onBeforeUndoRedo` (see "Undo and redo").
- `isEditing()`: a focused editor, or `#preventEditorHiding` (the Ctrl+Alt+M hold). The controller leaves an edited
  comment to the plugin: the pointer, the selection and Escape do not hide it, and a grid scroll treats it as an edit.
- `isPointerHeld()`: `#preventEditorAutoSwitch`, a press in the editor until the release (see "A press in the editor
  holds it open").

**Only a key opens it at once**: the controller records on each selection move whether `isKeyDownInProgress()`
(`../../shortcuts/recorder.ts`) was true. A click leaves the comment to the hover delay (`displayDelay`, on the
shared clock, so a cell with an error popup opens both in one task), and `selectCell()` or any other API move opens
nothing and closes a comment a key opened. Do not use `Selection#getSelectionSource()`: Ctrl+Arrow, Tab and the
Enter move after an edit do not mark it `keyboard` (`../../core/validationMessages/AGENTS.md`). A repeat of the same
cell keeps the flag it had, so an API call on the cell a key opened changes nothing.

The comment of the cell the selection's highlight is on opens in the render the selection move makes
(`afterRender`, which the controller listens to ahead of the focus manager's), and the controller syncs again on
`afterSelectionEnd`, `afterDeselect`, `afterScroll`, the end of a cell edit, and the end of a hover, as for the error
popup. **A keyboard-opened stack hides when its cell leaves the grid's view and comes back whole when the
still-selected cell is back** (`isPopupCellInGridView()`), whatever the pointer does. A key ends its selection on
`keyup` only, so with `afterSelectionEnd` alone the comment opened one task, or a whole key hold, after the error
popup: the keyboard reaches a comment with no pointer. It takes no focus (`shownBy: 'selection'`), and it closes when
the highlight leaves the cell. A focused editor is left alone. The comment shortcut and "Edit comment" still open it
for editing. When a hover ends, the controller shows the selection's stack again.

- **Escape** hides a hover comment, and a selection comment while its grid has the keyboard (`hot.isListening()`).
  The controller suppresses the cell (`PopupCellSources#suppressed`) until the pointer and the selection leave it, so
  the next selection change on the same cell does not reopen it, and it cancels a pending hover open.
  `preventDefault()` is never called: the page and the grid's own Escape still get the key. The suppression holds
  whatever opened the comment of the highlighted cell, and a hover show of a suppressed cell is skipped, so the
  comment and the error popup of one cell stay hidden together until the highlight leaves. An open cell editor, an
  edited comment (`isEditing()`) and an IME composition keep their Escape.
- **Escape is read in the capture phase**, on the grid's window and on every parent window the page can reach, before
  the grid acts on the key. The Escape that closes a cell editor reopens the comment (below), and a listener in the
  bubble phase then hid it again in the same press.
- **A cell editor hides it, and its end reopens it.** `afterBeginEditing` hides every popup of the stack (except the
  error popup of a rejected edit) and the controller adds one finish listener per editor; once the editor closed
  (saved or canceled), `#sync()` shows the highlighted cell's popups again, read only. While an editor is open the
  sync shows nothing. An editor that reopens on a rejected value keeps the comment hidden.
- **The cell names its shown comment, as it names the error popup.** While the comment is shown, whatever opened
  it, `#linkDescription()` writes "Comment." and the comment's text into a hidden copy in the grid root
  (`<guid>-comment`, `.htCommentText`) and adds its id at the end of the cell's `aria-describedby`, through the
  helpers the error popup uses (`utils/ui/popup/describedBy.ts`). It runs in `#writeEditor()`, so the link is
  written again after each repaint, before the focus reaches the cell, and after the error popup's (the controller
  writes the stack from the lowest rank): a cell with both reads the error, then the comment. `#closeEditor()`
  removes it, and a disable or `destroy()` removes the copy. An editor opened empty to add a comment, a hidden
  cell, and `ariaTags: false` get no link. The phrase is `COMMENTS_DESCRIPTION_TITLE`. Pinned by the "accessible
  description" cases of `tests/e2e/comment-popup.spec.ts`.
- **A hidden cell moves the comment to the nearest visible cell before it** (`onHiddenCell: 'anchor'`, read by
  `resolvePopupAnchorCell()` in `utils/ui/popup/cellInView.ts`), as on develop. A hidden first row or column has no
  visible cell before it: the comment stands at the grid's first visible one, as `#measureEditor()` anchors
  `showAtCell()` there, so a selection-opened comment stays open too. The error popup of the same cell
  closes (`'close'`), so the comment stands alone there, and both come back when the cell shows again while it is
  selected. The difference is deliberate and is a row of `tests/e2e/cell-popups-parity.spec.ts`.
- **An API selection of another cell leaves a pointer-opened comment open**, as on develop: it closes when the
  pointer leaves, or on a press on another cell or outside the grid (`#onPointerDown`). A comment a key opened hides
  on any selection move (`#sync()`). The parity matrix pins both for the error popup too.
- **A press outside every cell leaves a selection comment alone** (`#onPointerDown`): it closes with the
  selection, so it stays open while `outsideClickDeselects: false` keeps the highlight, and closes on Escape or
  when the highlight leaves. A hover comment still hides on such a press.
- **Stacking.** With an error popup on the same cell, the error stays at the cell and the comment sits under it,
  a theme gap (`var(--ht-gap-size)`) apart. The controller places the stack in one pass (`#placeStack()`): the lowest
  rank first, then each next member under the box before it (`computeStackedCellPopupPosition()`). Rank order: formula
  error, validation error, comment. The pointer moving from one popup of the cell to another keeps both
  (`#isInShownPopup()`).
- **The stack never overlaps.** `#measureEditor()` returns the height the comment can shrink to (`minHeight`: two
  lines of text with the textarea's padding and borders, `#measureMinEditorHeight()`, or its own height when that is
  smaller), and the controller keeps that much room, plus the gap, free under the error popup (`reserve`). The
  comment opens at full height beside its base when the window has the room; otherwise it
  shrinks to the room on the roomier side, never under `minHeight`, and the textarea scrolls. Only then is the error
  popup capped (it scrolls too). The shrunk size is a placement cap, so it is never saved to `META_STYLE`
  (`#writeEditor()` applies the cap before `observeSize()`, above). A window too small for the error popup and
  `minHeight` falls back to the old clamp, which overlaps.
- **One pass places the stack.** The controller measures every popup of the cell first, then writes each one under
  the box of the one before it, so the comment never reads a base that moves while the stack places.
- **Known limits.** A comment the API opened counts as a hover one for the scroll rule. After a press outside the
  grid the grid no longer listens, so Escape there leaves a selection comment open; it closes when the highlight
  moves, or on Escape once the grid has the keyboard again.

Pinned by `tests/e2e/comment-popup.spec.ts`.

## A disable and a data load must reach the controller's pending hover

The comment's hover timing is the cell popup clock's (`../../utils/ui/popup/cellPopupHover.ts`,
`../../utils/ui/AGENTS.md`): the controller asks it for the open and close steps, and the plugin starts no timer.

**`disablePlugin()` and `destroy()` call `#handle.remove()`**, which hides the comment and takes it out of the
controller. Without it a hover that armed an open just before `updateSettings({ comments: false })`, or a switch to a
sheet that turns the plugin off, opened the editor a moment later over a grid with the plugin off, and neither Escape
nor a click outside closed it: those handlers went with the plugin. With the member gone, the pending step runs over
the members left and opens no editor. Pinned by `__tests__/commentsDisableHover.unit.js` and
`tests/e2e/comments-plugin-off-hover.spec.ts`.

**`loadData()` drops the pending open only, and only when no member has content for the pointer's cell after the
load** (`#onAfterLoadData` in the controller cancels the open step, not the close step). The armed open names a cell
by position, so after `loadData()` or a sheet switch that keeps the plugin on it opened an empty editor over a cell of
the new data, and a typed note was saved there. A cell that still has a comment (a `cells` function, for one) keeps
the open: an app that reloads the same data more often than `displayDelay` never let a hovered comment open
otherwise. `getCommentAtCell()` reads `null`, not `undefined`, for a cell whose meta the load dropped, so
`hasContent()` takes both (`!!`). Two things must stay: the pending close step, or a comment whose close was already
armed stayed open; and `updateData()` must not be listened to, because React and Angular send it on every re-render
with the same data, and listening dropped every hover-armed open and every armed close. Pinned by
`__tests__/commentsDisableHover.unit.js` and `tests/e2e/comments-plugin-off-hover.spec.ts`.

## A press in the editor holds it open

The pointer reaching the editor must not close it, and for a resizer drag nothing else keeps it open. That is
DEV-2871 (reported as DEV-65), and a resizer drag is the way users met it:

- **The browser hit-tests a `mousemove` against the textarea's PRE-resize box** and applies the new size
  afterwards. One drag step wider than the distance from the pressed point to the box edge therefore reports
  the element *underneath* the pointer, which the controller reads as the pointer leaving the popup. Speed only
  decides how often that happens; a drag in small enough steps never leaves the box and never reproduced the bug.
- **`#preventEditorAutoSwitch` is the hold**, and it is set in **`#onInputElementMouseDown`**, never in a
  document-level handler: that handler calls `event.stopPropagation()`, so a mousedown on the textarea never
  reaches the controller's document listener. The controller reads it through `isPointerHeld()` and, while it is
  `true`, leaves the stack alone: `mouseover`, `mouseout` and `mousedown` change nothing. The hold lasts for the
  whole gesture, and the document's `mouseup` (`#onMouseUp`) clears it.

  **A press on the resizer does not focus the textarea, and that is the whole reason the hold exists.**
  Measured in Chrome: a primary press on the grip leaves the focus on `body`, while a press anywhere else
  on the textarea — primary or secondary — focuses it. A focused editor is already held open by `isEditing()`, so
  the grip press is the one gesture that had nothing holding it.

  That also bounds how bad a stranded flag can be, and it is easy to overestimate. The flag gates the
  pointer handlers of the controller, so a stuck `true` would suppress hover switching and the
  click-outside hide — but every press that could strand one **except** the grip press has focused the
  textarea, and focus suppresses the same things by design. So there is no reachable case where the flag
  is the visible cause, and no test here can honestly pin one. Two guards are kept as hygiene rather than
  as fixes: only the **primary button** sets it, and **`disablePlugin()` clears it** (the field is an
  instance field that `enablePlugin()` never touches, and a disable tears down the event manager that
  owned the pending `mouseup`). The remaining case, a grip release genuinely outside the browser window,
  heals on the user's next click anywhere.

**A pointer over any shown popup of the stack cancels the pending open and close steps** (`#isInShownPopup()`), so
the pointer leaving the editor and coming straight back inside the delay does not hide it.

The pointer cases are pinned by `tests/e2e/comments-editor-resize.spec.ts`.

Testing it needs a real browser — the stray event comes from the browser's hit-testing order and jsdom never
produces it. `tests/e2e/comments-editor-resize.spec.ts` owns it, and **its drag step must stay larger than
the page object's `GRAB_INSET`**, or the gesture reproduces nothing and the spec passes against unfixed
code. The 250 ms boundary is crossed with `page.clock`, because `toBeVisible()` resolves the moment it is
true and so would never observe a hide that is still pending.

## Resizing the box without dragging its grip

`commentResize.ts` (`CommentResize`, built once beside the editor) adds the two single-pointer and keyboard ways. The grip is the browser's, so a drag stays native and the class never stores a size: it calls `editor.setSize()`, and the editor's resize observer reports it to `#onEditorResize()`, which saves it like a drag (no undo step).

- **Keyboard:** `Ctrl`/`Cmd`+`Alt`+`R` in the focused editor, in the `plugin:comments` context. The arrow keys, `Enter` and `Escape` of the mode sit before the plugin's own shortcuts of the same group, so `Enter` adds no line and `Escape` closes nothing. Every callback returns `false`: the shortcut chain stops only on that.
- **Click, then click:** a press and a release on the grip's corner (16px, the inline end under RTL) that did not move arms `armPick()`. It is the `mouseup` that arms it: the browser keeps the grip to itself and a `click` does not arrive. Arming focuses the editor, which holds it open while the pointer crosses the grid (the hover logic hides an unfocused editor over a plain cell). The next click names the corner. `Escape` ends the pick and, as before, also closes the editor.
- `hide()` calls `cancel()`, so a hidden editor never keeps a mode or a pick.

Pinned by `tests/e2e/comments-editor-resize-alternatives.spec.ts`.

## Closing from the keyboard: the focus returns, and Escape reaches a hover comment

Escape is handled in two places, and both are needed (DEV-4008).

- **The `plugin:comments` shortcut, focused editor.** Escape and Ctrl/Cmd+Enter hide the editor, hand the
  keyboard back to `grid`, and then call `#returnFocusToCell()`. Hiding leaves the focus on the hidden
  textarea and then on `body`: the grid still listens, so the arrow keys work, but a screen reader has
  nothing focused (WCAG 2.4.3). The helper is `returnFocusToGrid()` from `../../utils/menu/menu/utils.ts`,
  called with the editor element as the closing surface, so it moves the focus only while it is still in
  the editor or on `body`, and only to a rendered highlighted cell. The target is the highlighted cell, not
  the comment's cell: they differ when the API opened the editor over another cell. The focus move blurs
  the textarea at once, so the blur's save runs inside the shortcut, not a frame later. Tab and Shift+Tab
  are left alone: they forward to the grid, whose selection change focuses the cell.
- **The controller's `keydown` listener, a comment a hover opened** (`#onKeyDown` in
  `../../utils/ui/popup/cellPopupController.ts`). Such a comment is not focused, so the plugin's shortcut never runs
  for it, and Escape has to hide it (WCAG 1.4.13). It is a window listener and not a `grid` shortcut, because a
  shortcut runs only while the grid listens: a user whose focus is in a field next to the grid can hover a comment,
  and a shortcut left it on screen. It hides a popup whose `shownBy` is `'hover'`, and one the selection opened while
  its grid `isListening()`. A comment `showAtCell()` or `show()` opened from the API (`shownBy: 'api'`) stays on
  Escape, as before: an application may show one on purpose. The listener does not call `preventDefault()`, so the
  grid's own Escape shortcuts run and the host page still gets an Escape it can act on (a dialog around the grid
  closes on the same press). It skips an Escape that ends an IME composition (`isComposing`), and one while a cell
  editor is open or a member is edited.

**Known limits.**

- The listener sits on the grid's window and on every parent window the page can reach. A parent page the
  browser does not let the grid read (another origin) never gets it.
- After Escape the pointer still rests on the cell, and the comment stays hidden until the pointer and the
  selection leave the cell (`PopupCellSources`).
- Escape cancels a pending hover open only when it hides a shown popup. With nothing shown it returns early, so a
  comment armed for the cell under the pointer still opens after the key.
- Escape in a focused editor with no cell selected (the editor opened through the API and focused by a
  click) depends on the grid's state, and neither case returns the focus to a cell, because
  `returnFocusToGrid()` needs a highlight. On a grid that was not listening before the click, the active
  context ends up as `grid` and Escape closes nothing. On a grid that was already listening (a cell was
  selected and deselected), Escape hides the editor and the focus falls to `body`. Both were so before
  DEV-4008.
- A hover open that finds its cell gone leaves a comment the API opened alone. It is a race no Playwright spec
  can hold: the browser reports the pointer over the changed grid, and that `mouseover` overrules the armed open.
  The Jest file pins it.

Pinned by `tests/e2e/comments-escape-focus.spec.ts` and `__tests__/commentsEscapeHover.unit.js`.

## The editor gives the keyboard to the grid scope before it takes it

`#onEditorFocus` sets `plugin:comments` on the field's `focus` event, which fires before its `focusin`. With
`ariaTags: false` a cell selected through the API leaves the focus on `body`, so no focus scope is active, and
that `focusin` is the grid scope's first activation: it switches the context to `grid` and records
`plugin:comments` as the context to restore. Two flows show it. Ctrl+Alt+M sets the context again right
after, which hid the switch, but the recorded name stayed, and a later explicit deactivation (a dialog
closing) put `plugin:comments` back with the editor closed, so the arrow keys stopped moving the selection.
A click into the field of a comment a hover showed sets nothing after the `focusin`, so the editor ran on
the grid's keys at once: typed text stayed, but the arrow keys moved the grid's selection.
An application's own focus scope around the grid gives the same result by another route: the `focusin`
activates the grid scope, which switches the context to `grid` at once. `#giveKeyboardToGridScope()`
therefore activates the grid scope first whenever another scope (or none) holds the keyboard, so the
`focusin` finds it active and changes nothing. A disabled grid scope (`isFocusScopeEnabled()` in
`focusManager/scopeManager.ts`; with `navigableHeaders` and no row or column headers the scope is always
disabled) is not activated: `activateScope()` does not ask `runOnlyIf`, so the `focusin` that finds no
enabled scope holding the field would deactivate it at once. With the grid scope disabled and an
application's own scope active that does not contain the field (the editor lives in `rootPortalElement`),
the `focusin` deactivates the application scope, and the scope manager keeps the grid listening because the
field is inside the disabled grid scope's area (`isInDisabledGridScope()` in `focusManager/scopeManager.ts`).
Its rollback of the application scope's context leaves `plugin:comments` alone, since the context already
moved off the scope's own, so Escape and Ctrl+Enter still reach the editor. Do not move this into the plugin
by deactivating the application scope first: a scope that does contain the field (one on `document.body`) is
then activated again by the `focusin`, as a first activation that takes the context from the editor, where it
is a re-activation that changes nothing.
A cell editor gets the same protection in the scope manager
instead (`isOpenEditorContextIn()` in `focusManager/scopeManager.ts`), because it sets its context and then
focuses its field, in that order, from many editors. Pinned by `tests/e2e/editor-shortcuts-aria-tags-off.spec.ts`.

## What survives a disable, and what has to be registered again

`disablePlugin()` removes every hook registered through the tracked `this.addHook()`, but the objects the
plugin built stay: `#editor` is created behind an `if (!...)` guard and lives until `destroy()`. So the two kinds
of registration go in opposite places, and #13410 got both wrong before it fixed them:

- **The member is added on every `enablePlugin()`** (`addCellPopup()`, outside the `#editor` create guard), and
  `disablePlugin()` removes it (`#handle.remove()`). The theme, the pointer, the selection and the scroll hooks are
  the controller's: it removes them with its last member and adds them again with the next one, so a theme change
  (`afterSetTheme`, which closes every popup of the cell stack) still hides the editor after a disable and an enable.
  Registering the member inside the create guard would leave the plugin off the controller after the first disable.
- **The editor's `resize` local hook is registered inside the create guard**, with the editor itself.
  `addLocalHook` in `../../mixins/localHooks.ts` pushes without a dedupe check, so registering it per enable
  leaves another one behind on each round trip and one resize runs `#onEditorResize()` once per past enable.

The shortcut context is a third case: `ShortcutManager` can create a context but never drop one, so
`plugin:comments` is immortal.

- `registerShortcuts()` takes it with `getOrCreateContext(SHORTCUTS_CONTEXT_NAME)`. `getContext` would
  throw `The "plugin:comments" context is already registered` on the second enable.
- `unregisterShortcuts()` calls `removeShortcutsByGroup(SHORTCUTS_GROUP)` on **both** `grid` and
  `plugin:comments`. Skipping the plugin context leaves a second copy of every shortcut in it after a
  re-enable.
- `disablePlugin()` also checks `getActiveContextName()` and hands the keyboard back to `grid`. Disabling
  the plugin while its editor had the focus otherwise leaves the emptied plugin context active, and the
  grid ignores the keyboard until the next click.

## The textarea is a field of the UI layer, named by a hidden label

`CommentEditor` builds the textarea with `createTextarea()` (`utils/ui/controls/`):
`div.htCommentsContainer > div.htComments > div.ht-field > label.ht-field__label--hidden + div.ht-field__control >
textarea.ht-textarea.htCommentTextArea#<id>`. Three things follow.

- **The name is the label's text, rewritten on every `show()`** from `getCellInputName()` (`utils/cellInputName.ts`,
  "Comment for <column>, row <n>"). It holds with `ariaTags: false`, and no `aria-label` is written. An `aria-label` the
  application set on the textarea still wins over the label, as ARIA does.
- **The container has no `handsontable` class, on purpose.** `.handsontable` sets `position: relative` and the grid's
  font (`base/_base.scss`), which would move the containing block of the absolute `.htComments`. So none of the layer's
  rules, all scoped under `.handsontable`, reaches the portal: `_comments.scss` hides the label (`visually-hidden`) and
  lays out `.ht-field` and `.ht-field__control` as plain blocks, and the textarea keeps the look it had.
- **The textarea's `parentNode` is the control box, not `.htComments`.** Code that walks up from the textarea uses
  `closest('.htComments')`; a child combinator `.htComments > .htCommentTextArea` matches nothing. The inline width and
  height and the native resize grip stay on the textarea (`commentResize` reads them there).

## Editor positioning

- **The editor is placed as the error popup is: the plugin measures and writes, the controller calls the engine.**
  `#measureEditor()` reads the cell's box and the editor's size; the controller reads the viewport's client size and
  the grid root's box, and calls `computeCellPopupPosition()` (`../../utils/ui/popup/placement/cellPopup.ts`): the
  inline end of the cell, top aligned, flipped to the inline start when it does not fit, kept inside the window
  (never the grid's box, so in a short grid it stays at its cell's row), 12px from its edge, and capped to it. The
  grid root's box only keeps a following editor with a cell the page scrolled out of the window.
  Under an error popup of the same cell it calls `computeStackedCellPopupPosition()` instead (see "The controller
  shows and hides the comment"). The result is in viewport coordinates; the editor is page-absolute, so the
  controller hands `#writeEditor()` `left - originX` and `top + scrollY`. The order is the member's and is part of
  the placement: `resetSize()` and the merged block's height before `getSize()` (in `#measureEditor()`), the cap's
  `setSize()` before `observeSize()` (in `#writeEditor()`, above). **The placement measures the
  textarea, not the `.htComments` element.** The textarea draws the border, the fill and the shadow, so a clamped
  comment ends 12px from the edge. The element is 4px taller by the empty line box under the inline textarea, and
  2px narrower (the textarea's `margin: 0 -1px`, which lays the comment over the cell's inline-end border, as in
  19.0). Measuring the element moved the drawn comment 1px and left it 16px from a clamped bottom edge, and the
  legacy `comments.spec.js` positions failed. The box does not reach up to the selection border. The fixture replay is
  `placement/__tests__/commentEditorReplay.unit.ts`.
- **The grid's own scroll goes through the shared cell popup rule; an ancestor's scroll and a resize follow.** One
  popup follower (`../../utils/ui/popup/follower.ts`), the controller's, carries the sources for the comment and the
  error popup.
  - The controller applies `decideCellPopupScroll()` on `afterScroll` (`#onGridScroll`): a hover (or API) comment
    hides; a selection comment, or one being edited (`isEditing()`: `#preventEditorHiding` or a focused editor),
    follows its cell while the cell is in the grid's view (`isPopupCellInGridView()`,
    `../../utils/ui/popup/cellInView.ts`) and hides once it leaves. The window is not asked: the page-absolute editor
    moves with a window scroll. While its cell is partly under the column header, the row header, or a frozen band,
    the editor stays shown and is cut at the band's edge (`clipCellPopup()` at the end of `#placeStack()`,
    `../../utils/ui/AGENTS.md`).
  - **A hover never takes over the comment the selection opened.** A wheel over a resting pointer sends
    `mouseover` and `mouseout` between scroll steps. `#openForPointer()` skips a member the selection shows at the
    cell already (only a comment the API opened is shown again as a hover one), or the comment became a hover one and
    closed on the next step. The close step runs `#sync()`, which shows nothing at a cell out of the grid's view, so a
    `mouseout` after the scroll does not open the comment again at a cell nobody sees.
  - The follower starts on the first show (`#showEntries()`) and stops once no popup is shown. Its `onScroll` and
    `onResize` place the stack again (`#placeAll()`).
  - `afterRefreshDimensions` places the stack again too (the grid refreshes its size a frame after a resize and
    moves a cell of a stretched grid again), but never hides it for a cell outside the window
    (`#onAfterRefreshDimensions`): a page scroll leaves the editor there, and a refresh with no scroll or resize
    must not hide it then.
  - The scroll listener acts only on a target that holds the grid root in the flat tree
    (`containsInFlatTree()`, `../../utils/ui/popup/flatTree.ts`: through a shadow host, and from a node shown
    in a slot to the scroller in the component's shadow root), in `#onScrollOutsideGrid`, and only for an
    element (`isHTMLElement()`). A window
    scroll's target is the document, so the listener ignores it: the page-absolute editor goes along with the
    page, shown or focused, and nothing places or hides it, as on develop. The editor's own textarea, another popup's list and an unrelated
    element move no cell.
  - `onAnchorMove` finds a reflow: content inserted above the grid, an image that loads, a sibling that grows
    moves the cell and fires no `scroll` or `resize`. The follower observes the grid root's own box
    (`IntersectionObserver`; a cell has no stable element, the grid redraws them) while the editor is shown, and
    each move runs `#placeAll()`. A window scroll is not a move: the follower compares the grid root's page
    position (rect plus `scrollX` and `scrollY`) and stays quiet when it did not change, so a shown comment
    editor, focused or not, is left where a page scroll puts it, as on develop. A scroll the browser anchors
    (it shifts `scrollY` so the root's rect stays) does move the page position, and places the stack like
    a reflow. The observer sees what moves inside the grid's own document; a reflow of a parent page moves the
    frame and not the cell, so the editor needs no follow for it.
  - A follow never hides the editor for a cell outside the window or outside the scrolled ancestor: the editor goes
    with its cell, out of the window and back, as the error popup of the cell does (`decideCellPopupScroll()`), so
    the stack never shows one popup without the other. The placement keeps it at a cell outside the window with no clamp only when it was placed beside the cell while the cell was in the window (`resolveCellPopupFollow()`, `followsCell`): an editor opened for a cell outside the window (a scrolled parent that puts the cell past the window edge) is moved inside the window, and stays there until the cell comes in, so the error popup does the same. The
    rest is `computeCellPopupPosition()`. Known limit: a scrolled ancestor smaller than the window clips the cell
    and not the popups, which are in the portal, so both float over the ancestor's other content until the cell
    leaves the window or comes back.
  - `#measureEditor()` returns `null` when the anchor row is no longer rendered (`wt.getCell()` answers a negative
    code), before it resets the editor's position to (0, 0), so the editor stays where it was. The controller then
    closes the popup, a focused editor too: `show()` returns `false` (where it used to throw), and a follow or
    `refreshEditor()` (`handle.place()`) hides it.
  - A follow runs the same measure and write as `refreshEditor()`, so the shrink to the viewport still runs
    before `observeSize()` and a follow never writes the shrunk size into `META_STYLE` (a resize to a small window
    and back restores the saved size).
  - **Limits.** Only the ancestor that scrolled is checked for clipping, not every clipping ancestor. A grid
    shown in a slot of a closed shadow root is not followed by that component's scroller: `assignedSlot` is
    `null` there, so neither the follower nor the containment check finds the slot (`../../utils/ui/AGENTS.md`,
    the follower). A scroller in a shadow root around the grid is followed: the follower listens on each one.
  - Pinned by `__tests__/commentsScrollHide.unit.js`, `__tests__/commentsFollowCell.unit.js`,
    `tests/e2e/comments-editor-follow.spec.ts` and `tests/e2e/popup-follow-shadow-scroll.spec.ts`.
- **Reset the editor position to (0, 0) before measuring**, or the previous position influences the
  opening-direction calculation.
- The editor flips left/right when it would leave the browser viewport.
- **The RTL flip is the cell popup engine's**, keyed on the grid's direction (`hot.isRtl()`) and judged against
  the limit box in viewport coordinates, so the page's scroll direction plays no part.
- **The editor's page origin comes from `box.originX`, which a transformed root element does not skew.**
  the controller subtracts `getViewportBox().originX` (where page x = 0 sits in the viewport) from the
  viewport `left` the engine returns. Computing it as `box.left - scrollX` counted the window scroll twice
  under `html { transform: translateX(20px) }`: the editor sat 50px off at `scrollX` 50, where develop was a
  constant 20px off. `popup-viewport-gutter.spec.ts` and `popup-viewport-gutter-hidden-scrollbars.spec.ts` pin it.
- **The default height follows a merged range that spans more than one row.** The box is a fixed `88px`
  textarea (`_comments.scss`), so on a merged range it stuck out below a short one and ended short of a tall
  one. With no saved `style`, `#measureEditor()` sizes it to the merged block through
  `#getMergedBlockHeight()` and `getEditorAnchorHeight()` (`utils.ts`), after `resetSize()` and before
  `getSize()`, so the flip and the viewport clamp see the real height. Five rules, each pinned by a case of
  `tests/e2e/comments-merged-editor-size.spec.ts` that goes red without it. (1) **Read the height from the
  MASTER table's cell** (`wt.getCell(coords)`), not from the topmost one the rest of the method uses: with a
  frozen row across the block, the topmost cell is the top overlay's copy, cut at the freeze line, and the box
  came out as tall as that part (58px for a 116px range). (2) **Fall back to the topmost cell only when the master has none AND no freeze line crosses the block.** A
  block in a frozen start column that the grid has scrolled away from is drawn by the overlay only
  (`getCell()` answers a negative code), and a block wholly in the frozen rows has no master cell once the grid
  scrolls past them. The overlay's copy is whole in both. A block that crosses `fixedRowsTop` or
  `fixedRowsBottom` keeps its `rowSpan` in the overlay but is drawn only as tall as the overlay, so the
  `rowSpan` cannot tell a cut copy from a whole one: the check is the freeze line
  (`countNotHiddenFixedRowsTop()` and the start of the bottom band, in renderable rows), and a crossing block
  keeps the default. (3) **Count the DRAWN rows, not the meta's `rowspan`.** Hidden rows shrink the cell, so `{ rowspan: 2 }` with its second row hidden is a
  one-row cell, and a one-row cell keeps the default like a plain one. (4) **A hidden row or column keeps the
  default** (`targetingPreviousRow`, `targetingOtherColumn`): the anchor is a neighbor's cell, which is not the
  range the comment belongs to, and a one-row cell there would give the box its own height (29px). (5) **The
  flip reads the block's height, not the topmost cell's** (`blockHeight ?? cellHeight`): the flip moves the box
  up by what sticks out below the range, and the cut copy made that the cut part as well.
  `resetSize()` runs first, always: a saved `style` holding only one size sets nothing, and used to leave the
  previous comment's derived height on the next box. The derived height is a display value that is never
  written to `META_STYLE`, because only `#onEditorResize()` writes it and the saved size wins. It is
  synchronous, so unlike the clamp it does not depend on running before `observeSize()`. With `virtualized`
  the master block is clamped to the rendered band (`../mergeCells/AGENTS.md`), so the box is as tall as the
  rendered part there. There is no minimum height, and no maximum beyond the viewport clamp: a range taller
  than the window gives a window-tall box.
- **A hidden row is positioned against the previous row's coords.** There is a standing
  `// TODO: Probably using hot.getCell would be the best` on this, with the note that showing an editor for
  a hidden cell might be removable altogether — a spec currently passes for it, so it stays.

## Context menu items

`contextMenuItem/` holds `addEditComment`, `readOnlyComment` and `removeComment`, wired through
`afterContextMenuDefaultOptions`. A new item goes there, not inline in `comments.ts`.

`show()` and `showAtCell()` open the editor on a cell with no comment, empty, and that is a contract: `addEditComment`
(Add comment) and the Ctrl+Alt+M shortcut call `show()` on such cells to author a comment, and applications call
`showAtCell()` for the same reason. Do not gate either on an existing comment; it is a breaking change. Leaving the focused
empty editor stores an empty comment (`{ value: '' }`), as before. The hover path is gated on the member's `hasContent()` (a comment with a value), not on
the editor opening, so it is not a guard for this. The empty editor is pinned for
`show()` through `showAtCell()` in `tests/e2e/comments-show-at-cell.spec.ts`. For Add comment, `comments.spec.js` pins only
that the editor opens on a cell without a comment, not that it is empty; `addEditComment` reaches the same `show()`.

The editor must keep the keyboard focus after "Add comment" and "Edit comment" close the menu. In Safari the
CopyPaste plugin's `body` `mouseleave` workaround used to take it (DEV-4026); the guard and its reason are in
`../copyPaste/AGENTS.md`, "Two Safari workarounds". Do not move focus again from this plugin to compensate.

`readOnlyComment`'s mark and click must agree on which cells count (DEV-124). Both go through
`getCommentReadOnlyState()`, which leaves out a hidden cell under a merged block and a cell with no
comment `value`. The mark can be `'mixed'`, so the click sets **one** state for every comment in the
active range – any read-only comment makes them all writable, otherwise they all become read-only –
and never writes to a cell without a comment. It used to flip each cell on its own, which turned a
mixed selection into the opposite mixed selection, and wrote value-less comment meta onto cells
that had no comment.

## Undo and redo

A comment is cell meta, so UndoRedo restores it from the step's journal - the plugin has no state
of its own to capture. What the plugin owns is how many steps a user action makes:

- **Every comment write is one operation** (`'comment'`): `updateCommentMeta()` and
  `removeComment()` run inside `runOperation()`, and so does each context menu item's loop over its
  range. Drop the wrapper from a menu item and one click becomes one undo step per cell.
- **The box size is never recorded.** `#onEditorResize()` writes the size under
  `operationScope.suppress()`. The resize observer reports every frame of a drag, so a recorded
  resize would push dozens of steps per drag, and the size is a view setting rather than content.
- **Leaving the editor without a change records nothing.** A blur, and the Tab shortcut, save
  through `#saveEditorComment()`, which compares the text with `#commentValueBeforeSave` (the text at
  focus) and suppresses an unchanged save. The save itself still runs, so a new comment with no
  text is created exactly as before; only its undo step is gone.
- **An undo refreshes an open editor** (`#refreshEditorContent()`, which the controller calls on `afterUndo` and
  `afterRedo`) when it changed the comment of the
  editor's cell. Otherwise the editor keeps the text from before the undo, and the next blur writes
  it back as a new step. The editor is hidden when its cell is gone. The comment is read in
  `beforeUndo`/`beforeRedo` (`#onBeforeUndoRedo`, which the controller calls; `#commentBeforeUndoRedo`), and an undo that left it as it was only
  repositions the editor: an editor opened by **Add comment** on an empty cell holds text nobody
  saved yet, and an API `undo()` of an unrelated step (from a timer, with no blur) closed it and
  dropped the text.
- **An undo that removes the comment under an open editor closes the editor without saving**
  (`#leaveEditorWithoutSave()`). Hiding a focused editor fires a blur, and that blur saves: with the
  editor refreshed to `''` it wrote an empty comment, and with the old text left in it wrote the undone
  comment back. So the blur is fired right there, under `#preventEditorSaveOnBlur`, and the flag is
  cleared at once - a flag left set would skip the save of the next real edit. Pinned in
  `tests/e2e/undo-plugin-state.spec.ts`.

## A sheet switch saves and closes the editor first

`_saveAndCloseEditor()` (`@private`) saves the open editor's text the way a blur does (`#saveEditorComment`) and
closes it without a second save (`#leaveEditorWithoutSave`). The sheets bar calls it before it captures the sheet it
leaves: an editor opened through the API is not blurred by a switch made through the API, so it stayed over the
arriving sheet and its text was saved into that sheet's cell. It saves only a focused editor. Typing needs the focus
and a blur saves on its own, so an unfocused editor (a hover preview, one the API opened) holds nothing new: saving
it wrote an empty comment, with an undo step, onto the cell. Do not widen the test to "the text differs from the
comment": `setCommentAtCell()` moves the plugin's range without touching the editor, so the text then belongs to
another cell, and the save wrote one cell's comment over another's. Pinned by `tests/e2e/sheets-bar-in-flight-work.spec.ts` and
`../sheetsBar/__tests__/inFlightSwitch.unit.js`.

## Where to look next

- The menu the items land in and the registration helper: `../../utils/menu/AGENTS.md`, `../contextMenu/AGENTS.md`.
- Theme reaction: the cell popup controller listens on `afterSetTheme` and closes every popup of the cell stack —
  `useTheme()` does not go through `updateSettings`, so nothing else would notice. The member is added again on
  every enable; see
  [What survives a disable](#what-survives-a-disable-and-what-has-to-be-registered-again).
- Cell meta storage and eviction: `../../dataMap/metaManager/AGENTS.md`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='comments'`
- `npm run test:unit --prefix handsontable -- --testPathPattern='comments'`
- `npm run test:e2e --prefix tests -- comments-editor-resize` (Playwright — the resize and hover-cancel
  behavior, which needs a real browser)
- `npm run test:e2e --prefix tests -- comments-merged-editor-size` (Playwright — the box height on merged
  ranges)
- `npm run test:e2e --prefix tests -- comments-escape-focus` (Playwright — the focus after a keyboard close,
  and Escape on a hover comment)
- `npm run test:e2e --prefix tests -- comments-editor-follow` (Playwright — the editor follows an ancestor
  scroll and a resize, and keeps its saved size)

## `renderMode: 'onChange'`

- The `htCommentCell` marker is written on the ELEMENT by `#onAfterRenderer`, from the cell meta, so a paint is the only thing that adds or removes it. `setComment`/`removeComment` write the meta through `setCellMeta`, which advances the cell's render version, and `updateSettings({ comments })` advances the render epoch - both repaint. A direct `disablePlugin()` does neither, so it calls `hot.markAllCellsChanged()` itself, or a skipped cell keeps the marker after the plugin is off.
