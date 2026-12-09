# Comments plugin — per-cell notes and their tooltip editor

The `comments` plugin stores a note on a cell and shows a floating editor for it. Read this before touching
`comments.ts`, `commentEditor.ts`, `displaySwitch.ts`, `editorResizeObserver.ts`, `viewport.ts`, `utils.ts`
or anything in `contextMenuItem/`.

## Proof of concept: the editor follows the Formula Builder error popup rules

On this branch the comment box follows the rules of hyperformula-ui's `ErrorPopup`, the same rules as the
ValidationMessages popup (`../../validators/validationMessages/AGENTS.md`). Where a section below describes the older behavior,
this section wins.

- **Placement**: `computeErrorPopupPosition()` (`../../utils/ui/popup/placement/errorPopup.ts`): top-aligned with
  the cell at its inline end (inline start under RTL), flipped to the other side when it leaves the limit, kept 12px
  inside the limit. The limit is the grid root's box cut to the viewport, or the viewport for a box larger than the
  grid's (a grid of a few rows). The editor's size (a saved `style`, or the
  merged block's height) is the popup size; a box larger than the room is capped with `setSize()` before
  `observeSize()`, so the cap is never saved to `META_STYLE`. The editor stays `position: absolute` in page
  coordinates: the result is shifted by `getViewportBox().originX` and `scrollY`. `computeCommentEditorPosition()`,
  the 8px viewport shrink and clamp, the flip up, and the reach up to the selection border are no longer used here.
- **Scroll**: `followScrollInFrames()` (`../../utils/ui/popup/hoverPopup.ts`): a capture-phase `scroll` on the window
  and on the grid's shadow root, one animation frame, then `#followCell()`, which places the editor again from the
  cell it reads by coordinates and hides it only when that cell is no longer rendered (focused or not). A cell
  outside the window no longer hides the editor; it stays clamped inside the limit, as the ValidationMessages popup
  does. The follower keeps the resize and the anchor-move sources; its `gridScroll` and `onScroll` sources and the
  `afterScroll` hide are gone.
- **Hover timing**: one rule for both popups. The show waits `displayDelay` (default `POPUP_HOVER_SHOW_DELAY`, 250ms)
  and the hide `POPUP_HOVER_HIDE_DELAY` (250ms) after the pointer left the cell and the popups; a return to either
  (or to a `HOVER_BRIDGE_ATTRIBUTE` popup) cancels it. `DisplaySwitch` keeps its own timers (its edge cases are pinned
  below) and reads both delays from `hoverPopup.ts`, which the ValidationMessages popup reads too.
- **Focus**: a commented cell that gets the focus shows its comment at once, read only, with the field not focused,
  as the ValidationMessages popup opens (`focusin` and `focusout` on `rootElement`; the grid focuses the highlighted
  cell of a selection, so a range selection opens the highlighted cell's comment only). A focus on a cell without a
  comment, or a focus that leaves the cells, moves the comment to the commented cell the pointer holds, or hides it;
  a move into the comment field is an edit and is left alone. When the pointer leaves a cell it opened, the comment
  moves to the focused commented cell. The pointer, the focus and the Escape suppression are kept in
  `PopupCellSources` (`../../utils/ui/popup/cellSources.ts`), shared with the ValidationMessages popup. A comment
  the API or a shortcut opened (`show()` clears `#shownBySource`) does not follow either source. Ctrl+Alt+M and
  "Edit comment" still open it with the field focused; a printable key still opens the cell editor, and
  `afterBeginEditing` hides the comment. Screen readers: the comment text already reaches the cell's description
  (`utils/cellDescription/`), and the box takes no focus and gets no `aria-errormessage`, so a reader hears the
  same as before (unverified with a reader).
- **Escape**: a capture-phase `keydown` on the window (`#onWindowKeyDown`) closes a comment the pointer or the focus
  opened, calls `preventDefault()` and `stopPropagation()`, and keeps that cell closed until the pointer, the focus
  and the selection's highlight have all left it (`#releaseSuppression()`, on `mouseover`, `focusin`, `focusout` and
  `afterSelection`). The guard is `isPopupEscape()`: no IME composition, no open cell editor, and the focus on the
  grid or on nothing. A comment opened for editing has the focus and keeps the `plugin:comments` Escape, which now
  suppresses the cell too: the focus returns to the cell, which would open the comment again. A comment the API
  opened stays.
- **Stacking**: the ValidationMessages popup of the same cell leads: it keeps the cell position, and the comment box
  stacks under it, `--ht-gap-size` apart on the same inline-start edge, or above it, through
  `computeStackedErrorPopupPosition()` with the popup as the base (grid limit, then viewport, then beside, then the
  clamp). Comments learns where that popup is from `utils/ui/popup/leadCellPopup.ts` (`getLeadCellPopup()`, and
  `onLeadCellPopupChange()`, which places the shown box again when the popup opens, moves or closes), not from a
  plugin import or a DOM query. A comment alone keeps the cell position, and goes back to it when the popup closes.
  A comment being edited (the field focused) is not moved by a change of the popup; the next placement (a scroll, a
  resize) uses the rule again. The size of the box (a saved size, a merged block's height) is kept; the stack may
  cap it to the room. The ValidationMessages popup still watches the box with a `MutationObserver`, for the
  pointer crossing between the two.
- **Shortcut (changes shipped behavior):** no opt-in option and no breaking-change handling. A real version needs an
  opt-in or a major release. The changes users can see: the box no longer reaches the selection border, no longer
  flips up, stays inside the grid's box (a small grid caps it), follows the grid's own scroll instead of hiding,
  stays when its cell leaves the window, takes Escape from the page (a dialog around the grid no longer closes on
  the same press), no longer closes on Escape while the focus is in a field outside the grid, shows when its cell
  gets the focus (a keyboard selection, `selectCell()` on a listening grid), and stays closed after the editing
  Escape while the focus stays on its cell.

Pinned by `__tests__/commentsErrorPopupRules.unit.js`, `__tests__/commentsFollowCell.unit.js`, and
`__tests__/commentsScrollHide.unit.js`. The Jasmine and Playwright specs that pin the older placement, scroll hide
and Escape still expect it and were not changed.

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
- The editor's focus handler and `#onAfterUndoRedo` return early (or hide) for a range on a header. Without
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

## Shadow DOM: the handlers are bound twice, and the dedupe is required

A shadow-hosted grid binds the pointer handlers **twice** — once inside the shadow tree, once on the
document — and the two bindings never see the same element. The in-tree listener gets the real cell; the
document listener gets the *retargeted shadow host*. That is intrinsic to event retargeting, not specific to
a sandboxed host.

Left undeduped, one hover shows the tooltip from the shadow-root listener and then hides it from the
document listener — which also clears the display switch's flag, so the debounced show is dropped and the
tooltip never appears at all (#8624 / DEV-2596). So:

- **An event is claimed by the first listener that receives it.** The shadow-root listener runs first (the
  event reaches the `ShadowRoot` before it crosses to the host), so it wins for anything inside the grid,
  and the document listener keeps handling only what never entered the shadow tree.
- **Everything hangs off one gate.** `isShadowRoot()` recognizes a native shadow root — a
  `DOCUMENT_FRAGMENT_NODE` carrying a `host`. A host whose *synthetic* root does not match that shape leaves
  the gate `null`, which makes the second binding, the dedupe and the point reader all inert, and the grid
  behaves exactly as it did before the fix. The Playwright fixture mounts a native shadow root, so the
  gate's false side is **not covered by tests** — change it carefully.
- **`elementFromPoint()` does not pierce shadow boundaries.** On a document it resolves to the shadow host.
  `#cellBelowCursor` reads it and feeds a `=== target` short circuit in `#onMouseOver`. A
  one-`mouseover`-per-cell pointer move never reaches that short circuit, so for cell hovering it is
  hygiene with no visible behavior — but **a resizer drag does reach it**, which is why the editor-hover
  cancel below has to sit in front of it. Do not build anything else on it.

Grid-wide shadow-DOM rules (`getDeepActiveElement()`, `getShadowHostChain()`, `composedPath()`) are in the
core-package `../../../AGENTS.md`.

## The size clamp must run BEFORE `observeSize()`

The editor is capped to the viewport by `shrinkSizeToViewport`, `clampPositionToViewport` and
`VIEWPORT_MARGIN = 8`, which live in the placement engine (`../../utils/ui/popup/placement/rules/overflow.ts`;
`viewport.ts` re-exports them, with no warning) — mostly a mobile concern. The `setSize` that applies the
clamp **must** happen before `observeSize()`, so `EditorResizeObserver`'s `#ignoreInitialCall` guard swallows the resulting resize
event. In the other order, the clamped size is persisted to the cell meta and overwrites the size the user
had chosen.

Both functions are pure — no DOM, no Handsontable — so they are unit-testable in isolation, and the engine's
fixture replay runs them. Keep them that way.

## `DisplaySwitch` owns the show/hide delays

Show is a `debounce`d call whose reference is **immutable** (re-creating it per hover would never fire);
hide is a plain `setTimeout`. The API is `show(range)` / `hide()` / `cancelHiding()` / `keepVisible()` /
`cancel()` / `updateDelay()` —
`updateDelay()` is what builds the debounced show, so it is also the constructor path.

**`disablePlugin()` calls `cancel()` first**, and `destroy()` does too. `cancel()` drops the debounced
show, the tracked hide timer and the carried-over range, and sets the flag back to its initial `true`.
Without it a hover that armed a show just before `updateSettings({ comments: false })`, or a switch to a
sheet that turns the plugin off, opened the editor a moment later over a grid with the plugin off, and
neither Escape nor a click outside closed it: those handlers went with the plugin. Pinned by
`__tests__/commentsDisableHover.unit.js` and `tests/e2e/comments-plugin-off-hover.spec.ts`.

**`loadData()` drops the pending show only, and only when the armed cell has no comment after the load**
(`afterLoadData` calls `cancelShow()`, not `cancel()`). The armed show names a cell by position, so after
`loadData()` or a sheet switch that keeps the plugin on it opened an empty editor over a cell of the new data,
and a typed note was saved there. A cell that still has a comment (a `cells` function, for one) keeps the
show: an app that reloads the same data more often than `displayDelay` never let a hovered comment open
otherwise. `getCommentAtCell()` reads `null`, not `undefined`, for a cell whose meta the load dropped, so
the check takes both. Two things must stay: the pending
hide and the last-action flag, or a comment whose hide was already armed stayed open; and `updateData()` must
not be listened to, because React and Angular send it on every re-render with the same data, and listening
dropped every hover-armed show and every armed hide. Pinned by `__tests__/commentsDisableHover.unit.js` and
`tests/e2e/comments-plugin-off-hover.spec.ts`.

Its internal flag records whether the last action was a show or a hide. Anything that hides the tooltip
clears that flag — which is exactly the shadow-DOM double-binding failure above.

`hide()` reassigns `hidingTimer` **without clearing the previous one**, so several timers can be pending at
once and `cancelHiding()` only ever clears the last. It still works, because every timer callback re-checks
`wasLastActionShow` and `cancelHiding()` flips that to `true` — the flag is what does the work, not the
`clearTimeout`. Do not "simplify" that check away.

## Being over the editor must CANCEL a pending hide

The hide branch of `#onMouseOver` fires for anything in the rendered tree that is not a commented cell, and
for a long time nothing called it off except `showAtCell()`, which only runs for a commented cell. So the
pointer leaving the editor and coming straight back — inside the 250 ms delay — still hid it. That is
DEV-2871 (reported as DEV-65), and a resizer drag is the way users met it:

- **The browser hit-tests a `mousemove` against the textarea's PRE-resize box** and applies the new size
  afterwards. One drag step wider than the distance from the pressed point to the box edge therefore reports
  the element *underneath* the pointer, which reaches the hide branch. Speed only decides how often that
  happens; a drag in small enough steps never leaves the box and never reproduced the bug.
- **The cancel has to run BEFORE the guard block**, not as another `else if` at the bottom. By the time the
  next event arrives over the grown textarea, `#cellBelowCursor` already holds that textarea, so the
  `=== target` short circuit returns first and swallows the cancel. A fix placed in the `else if` chain
  passes the hover-out-and-back case and still fails every resize drag — measured, not assumed.
- **`#preventEditorAutoSwitch` is live again**, and it is set in **`#onInputElementMouseDown`**, never in
  `#onMouseDown`: that handler calls `event.stopPropagation()`, so a mousedown on the textarea never
  reaches the document-level one. It holds the editor open for the whole gesture, and the document's
  `mouseup` clears it. The two sites that used to set this flag were deleted with
  `onContextMenuAddComment()`/`onContextMenuRemoveComment()` in the accessibility epic; the deleted
  `onContextMenuAddComment` set it beside a `cancelHiding()`, the same pair used here.

  **A press on the resizer does not focus the textarea, and that is the whole reason the flag exists.**
  Measured in Chrome: a primary press on the grip leaves the focus on `body`, while a press anywhere else
  on the textarea — primary or secondary — focuses it. A focused editor is already held open by the
  `isFocused()` short circuit, so the grip press is the one gesture that had nothing holding it.

  That also bounds how bad a stranded flag can be, and it is easy to overestimate. The flag gates the
  *show* branch too, and `#onMouseDown` reads it, so a stuck `true` would suppress hover switching and the
  click-outside hide — but every press that could strand one **except** the grip press has focused the
  textarea, and focus suppresses the same things by design. So there is no reachable case where the flag
  is the visible cause, and no test here can honestly pin one. Two guards are kept as hygiene rather than
  as fixes: only the **primary button** sets it, and **`disablePlugin()` clears it** (the field is an
  instance field that `enablePlugin()` never touches, and a disable tears down the event manager that
  owned the pending `mouseup`). The remaining case, a grip release genuinely outside the browser window,
  heals on the user's next click anywhere.

Two things follow from that ordering, and both cost a round of review to find.

**The early return skips the `#cellBelowCursor` write, so the branch has to clear the field itself.** Left
alone, the field keeps naming the cell the pointer left the editor *for* — routinely a plain, comment-less
cell. Moving back onto that same cell then matches the `=== target` short circuit, no hide is ever armed, and
the editor stays open until some *other* cell is visited. Setting it to `null` keeps the short circuit doing
only its own job (dropping a repeated event for one cell) across a trip over the editor.

**Cancelling a hide also revives a show, so the hold uses `keepVisible()` and not `cancelHiding()`.**
`cancelHiding()` sets `wasLastActionShow` back to `true`, and that flag is the only thing suppressing a
debounced show that a later `hide()` had already overruled — `hide()` never clears the pending show, and
cannot, because the show is what a hover asked for. So a plain `cancelHiding()` here lets a show armed for
*another* commented cell fire a moment later, and the comment on screen is replaced while the pointer rests
on the editor. Measured with three pointer moves inside one 250 ms window. `keepVisible()` drops the pending
show first (the `debounce` helper returns a function carrying `cancel()`), then cancels the hide.

**And `updateDelay()` has to cancel, carry over, AND skip — all three.** It is the `updatePlugin()` path, so
the wrappers reach it on every commit, and a settings update inside the 250 ms display delay is ordinary
rather than exotic. Each half of the rule is a defect on its own, and the first two were shipped one after
the other:

- **Cancel.** A `debounce()` result keeps its timer inside its own closure, so overwriting the field leaves
  that timer live with nothing holding a reference to stop it — and it still closes over the instance, so it
  reads `wasLastActionShow` and shows a comment anyway. `keepVisible()` can only reach the *current*
  function, so one orphan defeats it.
- **Carry over.** Cancelling alone drops a hover the user already started, and the comment then never
  appears until the pointer moves again. `#pendingShowRange` is the only piece of that state living outside
  the closure, which is what lets the rebuild re-arm it on the replacement. **`hide()` clears that field**,
  because a hide overrules the hover: re-arming an overruled show puts a copy of it beyond the reach of the
  flag that was suppressing it, and the next `cancelHiding()` — which is what `showAtCell()` does when
  another cell's comment is opened — then lets the stale timer replace it. The armed timer itself is still
  left alone by `hide()`; the flag gating it, and `cancelHiding()` reviving it, are long-standing behavior.
- **Skip.** When the delay is unchanged there is nothing to rebuild, so `updateDelay()` returns early and a
  pending show keeps its original schedule. That is the common call by a distance, and it keeps an unrelated
  settings update from disturbing the hover's timing at all.

All three are pinned by `displaySwitch.unit.ts`, and each test is red without its own half. A test that
stubs `showDebounced` must give the stub a `cancel`, which is what the field's type has always promised.

The pointer cases are pinned by `tests/e2e/comments-editor-resize.spec.ts`.

Testing it needs a real browser — the stray event comes from the browser's hit-testing order and jsdom never
produces it. `tests/e2e/comments-editor-resize.spec.ts` owns it, and **its drag step must stay larger than
the page object's `GRAB_INSET`**, or the gesture reproduces nothing and the spec passes against unfixed
code. The 250 ms boundary is crossed with `page.clock`, because `toBeVisible()` resolves the moment it is
true and so would never observe a hide that is still pending.

## A hover bridge popup counts as part of the editor

`#onMouseOver` arms the hide for any target in the rendered tree that is not a commented cell, so a popup another
plugin stacks next to the editor (the ValidationMessages popup of the same cell) hid the comment as soon as the
pointer reached it. A target inside an element with `HOVER_BRIDGE_ATTRIBUTE` (`utils/ui/popup/marker.ts`,
`isInsideHoverBridge()`) now keeps a shown editor (`keepVisible()`), clears `#cellBelowCursor`, and arms nothing.
With the editor hidden it changes nothing, so a show armed for a commented cell still runs. A press on such a popup
is the popup's own to stop: ValidationMessages stops its `mousedown`, so `#onMouseDown` never sees it. Pinned by the
comment case of `validators/validationMessages/__tests__/validationMessages.unit.js`.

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
- **A `keydown` listener on the document, a comment a hover opened** (`#onDocumentKeyDown`). Such a comment
  is not focused, so the plugin's shortcut never runs for it, and Escape has to hide it (WCAG 1.4.13). It
  is a document listener and not a `grid` shortcut, because a shortcut runs only while the grid listens: a
  user whose focus is in a field next to the grid can hover a comment, and a shortcut left it on screen.
  Its guard is `#shownByHover && visible && !focused`: `show()` clears the flag, the display switch's
  `show` hook sets it when `showAtCell()` returned `true`, and `hide()` clears it. So a comment
  `showAtCell()` or `show()` opened from the API stays on Escape, as before: an application may show one
  on purpose. Set the flag only on a successful show: a failed one (the hovered cell left the grid inside
  the display delay) returns before `show()` clears anything, and setting it from `isVisible()` marked an
  API comment that was on screen as a hover's. The listener does not call `preventDefault()`, so the grid's
  own Escape shortcuts run and the host page still gets an Escape it can act on (a dialog around the grid
  closes on the same press). It skips an Escape that ends an IME composition (`isComposing`).

**Known limits.**

- The listener is on the grid's own document. With the grid in an iframe and the focus in the parent
  document, Escape does not reach it.
- After Escape the pointer still rests on the cell. A plain cell fires no `mouseover` until the pointer
  leaves it, so the comment stays hidden. A cell with child elements (a checkbox, a dropdown arrow, HTML
  from a renderer) fires one when the pointer crosses onto a child, and the comment shows again after the
  display delay.
- A show already armed for another commented cell is not canceled: it is a new hover.
- Escape in a focused editor with no cell selected (the editor opened through the API and focused by a
  click) depends on the grid's state, and neither case returns the focus to a cell, because
  `returnFocusToGrid()` needs a highlight. On a grid that was not listening before the click, the active
  context ends up as `grid` and Escape closes nothing. On a grid that was already listening (a cell was
  selected and deselected), Escape hides the editor and the focus falls to `body`. Both were so before
  DEV-4008.
- A failed hover show is a race no Playwright spec can hold: the browser reports the pointer over the
  changed grid, and that `mouseover` overrules the armed show. The Jest file pins it.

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
disabled) is not activated: `activateScope()` does not ask `runOnlyIf`, and the `focusin` that finds no
enabled scope holding the field deactivates the active one and unlistens the grid, so Escape and Ctrl+Enter
did nothing and the note was lost. **Known limit:** with the grid scope disabled and an application's own
scope active, that `focusin` still unlistens the grid when the application scope does not contain the
field (the editor lives in `rootPortalElement`), so the editor gets no keys. Deactivating the application
scope first is not a fix: a scope that does contain the field (one on `document.body`) is then activated
again by the `focusin`, as a first activation that takes the context from the editor, where it used to be
a re-activation that changed nothing.
A cell editor gets the same protection in the scope manager
instead (`isOpenEditorContextIn()` in `focusManager/scopeManager.ts`), because it sets its context and then
focuses its field, in that order, from many editors. Pinned by `tests/e2e/editor-shortcuts-aria-tags-off.spec.ts`.

## What survives a disable, and what has to be registered again

`disablePlugin()` removes every hook registered through the tracked `this.addHook()`, but the objects the
plugin built stay: `#editor` and `#displaySwitch` are created behind `if (!...)` guards and live until
`destroy()`. So the two kinds of listener go in opposite places, and #13410 got both wrong before it fixed
them:

- **`afterSetTheme` is registered on every `enablePlugin()`**, outside the `#editor` create guard. Inside
  it, the hook is removed by the first disable and never comes back, and a theme change then stops hiding
  the editor.
- **The `DisplaySwitch` `hide` / `show` local hooks are registered inside the create guard**, with the
  switch itself. `addLocalHook` in `../../mixins/localHooks.ts` pushes without a dedupe check, so
  registering them per enable leaves another pair behind on each round trip and one hover ends up running
  `showAtCell()` once per past enable. The editor's `resize` hook sits inside its guard for the same
  reason.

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

## Editor positioning

- **The arithmetic is the placement engine's; `refreshEditor()` reads, calls, and writes.** It reads the cell's
  box, the editor's size, the window's size, scroll and scrollbars, and passes them to
  `computeCommentEditorPosition()` (`../../utils/ui/popup/placement/commentEditor.ts`), then shrinks, clamps and
  adds `computeSelectionBorderReach()`. The order is the owner's and is part of the placement: `resetSize()` and
  the merged block's height before `getSize()`, the shrink's `setSize()` before `observeSize()` (above). A rule
  of where the editor opens changes in the engine, and its fixture replay
  (`placement/__tests__/commentEditorReplay.unit.ts`) and hand-worked cases (`commentEditor.unit.ts`) with it.
- **The editor hides on the grid's own scroll, and follows an ancestor's scroll and a resize.** One popup
  follower (`../../utils/ui/popup/follower.ts`), created in `enablePlugin()`, carries four sources.
  - `gridScroll` hides the editor on `afterScroll`, registered through the plugin's `addHook()`, so a disable
    removes it. A focused editor follows its cell there instead (`#followCell()`): a grid without a height
    scrolls with the element around it, and that scroll reaches the grid as its own `afterScroll`, right after
    the follower's capture listener placed the editor, so hiding there would undo the follow while the user types.
  - `onScroll` and `onResize` are DOM listeners that run only between `show()` (which calls `start()`) and
    `hide()` (`stop()`). Both place the editor again through `#followCell()`.
  - `afterRefreshDimensions` places the editor again too (the grid refreshes its size a frame after a resize and
    moves a cell of a stretched grid again), but never hides it for a cell outside the window
    (`#onAfterRefreshDimensions`): a page scroll leaves the editor there, and a refresh with no scroll or resize
    must not hide it then.
  - The scroll listener acts only on a target that contains the grid root, directly or through a shadow host
    (`getShadowHostChain()`), in `#onScrollOutsideGrid`, and only for an element (`isHTMLElement()`). A window
    scroll's target is the document, so the listener ignores it: the page-absolute editor goes along with the
    page, shown or focused, and nothing places or hides it, as on develop. The editor's own textarea, another popup's list and an unrelated
    element move no cell.
  - `onAnchorMove` finds a reflow: content inserted above the grid, an image that loads, a sibling that grows
    moves the cell and fires no `scroll` or `resize`. The follower observes the grid root's own box
    (`IntersectionObserver`; a cell has no stable element, the grid redraws them) while the editor is shown, and
    each move runs `#followCell()`. A window scroll is not a move: the follower compares the grid root's page
    position (rect plus `scrollX` and `scrollY`) and stays quiet when it did not change, so a shown comment
    editor, focused or not, is left where a page scroll puts it, as on develop. A scroll the browser anchors
    (it shifts `scrollY` so the root's rect stays) does move the page position, and runs `#followCell()` like
    a reflow. The observer sees what moves inside the grid's own document; a reflow of a parent page moves the
    frame and not the cell, so the editor needs no follow for it.
  - A follow hides the editor when its cell left the window, or when the scrolled ancestor no longer shows any of
    it; otherwise the viewport clamp would pin it to the window's edge, away from its cell. A focused editor (or
    one `#preventEditorHiding` holds) is placed and never hidden, so a resize while the user types does not end
    the edit.
  - `#placeEditor()` returns `null` when the anchor row is no longer rendered (`wt.getCell()` answers a negative
    code), before it resets the editor's position to (0, 0), so the editor stays where it was. Every caller hides
    then, a focused editor too: `show()` (which returns `false`, where it used to throw), a follow, and the refresh.
  - `#followCell()` runs the same `#placeEditor()` as `refreshEditor()`, so the shrink to the viewport still runs
    before `observeSize()` and a follow never writes the shrunk size into `META_STYLE` (a resize to a small window
    and back restores the saved size).
  - **Limits.** Only the ancestor that scrolled is checked for clipping, not every clipping ancestor. A scroller
    inside the same shadow root as the grid is not followed: `scroll` is not composed, so it never reaches the
    follower's document listener (that belongs to `follower.ts`).
  - Pinned by `__tests__/commentsScrollHide.unit.js`, `__tests__/commentsFollowCell.unit.js` and
    `tests/e2e/comments-editor-follow.spec.ts`.
- **Reset the editor position to (0, 0) before measuring**, or the previous position influences the
  opening-direction calculation.
- The editor flips left/right when it would leave the browser viewport.
- **The box reaches up to the top edge of the cell's selection border, by as much as the border is drawn above the
  cell.** The 2px border is drawn up to `EDITOR_TOP_OVERLAP` (1px) outside the cell's box, and the design has the
  editor flush with it (the box's start border already overlaps the border's end edge through the textarea's
  `margin: 0 -1px`). The reach is MEASURED, never assumed: `getSelectionBorderOverhang()` (`utils.ts`) reads the
  drawn `.wtBorder.current` edges next to the cell's table and answers the gap between the border's top and the
  cell's top, `0` when the border does not enclose the cell. Reading it avoids repeating `border.ts`, which moves
  the border back onto the cell's top edge under a column header, on a cell that draws its own top border, and
  under an overlay: a constant 1px reached past the border there. It also answers `0` for a comment opened by a
  hover (nothing selected) and for a selection elsewhere, with no condition of ours. The reach is applied AFTER
  the clamp, and only when the box sits on its own cell: not flipped up (a flipped box keeps its own placement,
  its bottom ending 1px above the cell's bottom edge, pinned by the flip specs), not clamped, and not anchored to
  the neighbor of a hidden row or column (`targetingPreviousRow`, `targetingOtherColumn`: the border drawn there
  is the neighbor's). The reach is also capped by the room above the cell in the window (`y - scrollY`).
  Subtracting the 1px before the clamp looked simpler and broke a cell at the window's top edge: `y` went to -1,
  below the viewport's top edge, so `clampPositionToViewport` moved the box a whole margin (8px) down. Pinned by
  `tests/e2e/comments-editor-selection-alignment.spec.ts` (all three themes: a plain cell, a scrolled window, the
  window's top edge, the row under the column headers, the row under a frozen row, no selection, another cell's
  border, a hidden column).
  The legacy `__tests__/comments.spec.js` never selects the comment cell, so it expects no reach and does not pin
  this. `utils.unit.js` pins the helper's branches with stubbed boxes.
  **Two limits.** The helper depends on the Walkontable DOM names `.wtSpreader`, `.htBorders`, `.wtBorder.current`
  and `:not(.corner)`, and on `.current` being the single focus highlight: rename any of them and the box silently
  stops reaching, and only the Playwright cases notice. And it reads what is drawn NOW, so an editor opened inside
  `hot.batch()` or `suspendRender()` right after a selection sees the previous border (no reach, never a wrong
  one), and a comment cell inside a range that is not the active cell has only the `.area` outline, which the helper
  does not read.
- **The RTL flip compares against the viewport, not the document extent.** The branch is keyed on the
  grid's direction (`hot.isRtl()`), not the page's, so `scrollX` can be zero, negative (RTL page), or
  positive (RTL grid on an LTR page). The viewport's left edge in document coordinates is
  `rootWindow.scrollX` in all three **on a page nothing moves**; under a transformed root element it is
  `visible.left - box.originX`, where `visible` is `getVisibleRangeX()` (`popup/placement/geometry.ts`), because
  the transform moves page x = 0 away from where the scroll offset puts it (an RTL editor that fit 10px inside
  the viewport flipped under `translateX(20px)`, and one 10px outside it did not under `translateX(-20px)`). The flip, the
  clamp and the LTR right-edge test all read that range, never `box.left` and `box.right` of a transformed root,
  which move with the transform. A scrollbar drawn on the left of a transformed page is not told apart from the
  shift and reads as 0. The document's leftmost x (`-(scrollWidth - clientWidth)`) matches
  it only for an RTL page scrolled all the way to its inline end, so other scroll states missed the flip
  and `clampPositionToViewport` put the editor on the cell. Never reduce the check to a sign-based or
  document-based one. Where an RTL page's vertical scrollbar sits is not settled: headless Chromium draws it on
  the right (measured with and without `--force-ui-direction=rtl`), and Firefox's `layout.scrollbar.side` and
  desktop Chrome on an RTL system were not measured (headless Firefox did not start in the environment that
  measured this). The flip and the clamp do not guess a side: they read the viewport box
  (`getViewportBox()`, `../../utils/ui/AGENTS.md`), which is where a scrollbar or a reserved
  `scrollbar-gutter` of either side shows up.
- **The editor's page origin comes from `box.originX`, which a transformed root element does not skew.**
  `refreshEditor()` passes `getViewportBox().originX` to `computeCommentEditorPosition()` as `viewport.originX`
  (where page x = 0 sits in the viewport). Computing it as `box.left - scrollX` counted the window scroll twice
  under `html { transform: translateX(20px) }`: the editor sat 50px off at `scrollX` 50, where develop was a
  constant 20px off. `popup-viewport-gutter.spec.ts` and `popup-viewport-gutter-hidden-scrollbars.spec.ts` pin it.
- **The default height follows a merged range that spans more than one row.** The box is a fixed `88px`
  textarea (`_comments.scss`), so on a merged range it stuck out below a short one and ended short of a tall
  one. With no saved `style`, `refreshEditor()` sizes it to the merged block through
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
empty editor stores an empty comment (`{ value: '' }`), as before. The hover path is gated on the `htCommentCell` class
(`targetIsCellWithComment()`), not on the comment meta, so it is not a guard for this. The empty editor is pinned for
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
- **An undo refreshes an open editor** (`#onAfterUndoRedo`) when it changed the comment of the
  editor's cell. Otherwise the editor keeps the text from before the undo, and the next blur writes
  it back as a new step. The editor is hidden when its cell is gone. The comment is read in
  `beforeUndo`/`beforeRedo` (`#commentBeforeUndoRedo`), and an undo that left it as it was only
  repositions the editor: an editor opened by **Add comment** on an empty cell holds text nobody
  saved yet, and an API `undo()` of an unrelated step (from a timer, with no blur) closed it and
  dropped the text.
- **An undo that removes the comment under an open editor closes the editor without saving**
  (`#closeEditorWithoutSave()`). Hiding a focused editor fires a blur, and that blur saves: with the
  editor refreshed to `''` it wrote an empty comment, and with the old text left in it wrote the undone
  comment back. So the blur is fired right there, under `#preventEditorSaveOnBlur`, and the flag is
  cleared at once - a flag left set would skip the save of the next real edit. Pinned in
  `tests/e2e/undo-plugin-state.spec.ts`.

## A sheet switch saves and closes the editor first

`_saveAndCloseEditor()` (`@private`) saves the open editor's text the way a blur does (`#saveEditorComment`) and
closes it without a second save (`#closeEditorWithoutSave`). The sheets bar calls it before it captures the sheet it
leaves: an editor opened through the API is not blurred by a switch made through the API, so it stayed over the
arriving sheet and its text was saved into that sheet's cell. It saves only a focused editor. Typing needs the focus
and a blur saves on its own, so an unfocused editor (a hover preview, one the API opened) holds nothing new: saving
it wrote an empty comment, with an undo step, onto the cell. Do not widen the test to "the text differs from the
comment": `setCommentAtCell()` moves the plugin's range without touching the editor, so the text then belongs to
another cell, and the save wrote one cell's comment over another's. Pinned by `tests/e2e/sheets-bar-in-flight-work.spec.ts` and
`../sheetsBar/__tests__/inFlightSwitch.unit.js`.

## Where to look next

- The menu the items land in and the registration helper: `../../utils/menu/AGENTS.md`, `../contextMenu/AGENTS.md`.
- Theme reaction: this plugin listens on `afterSetTheme` — `useTheme()` does not go through
  `updateSettings`, so nothing else would notice. The hook is re-registered on every enable; see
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
