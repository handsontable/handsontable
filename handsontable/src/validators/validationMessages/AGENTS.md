# ValidationMessages – the message of an invalid cell, next to the cell

Proof of concept. Shows why a cell's value is invalid in a small read-only popup. The popup's behavior and look copy
the Formula Builder error popup (hyperformula-ui's `ErrorPopup`, `.hfe-error`), not the Comments editor.

## Not a plugin: core creates and owns it

- It is a core module, not a plugin: no `BasePlugin`, no plugin registry entry, no `feature.json`, nothing in
  `plugins/index.ts` or `Handsontable.plugins`. It sits under `src/validators/` next to the validators it serves,
  and the feature manifest skips the folder (`REGISTRIES` in `scripts/utils/feature-manifest.js`), because it is not
  a registered validator.
- `core.ts` wires it the way it wires the selection announcer: `installValidationMessages(instance)` once per root
  instance after the view exists, `getValidationMessages(instance)?.syncWithSettings()` in
  `notifySettingsUpdated()` before `afterUpdateSettings`, and `uninstallValidationMessages(instance)` in `destroy()`
  before the plugins are destroyed. The instance is kept in a module `WeakMap`; the tests read it through
  `getValidationMessages(hot)`.
- The grid option `validationMessages` (`metaSchema`, default `false`, category Core) turns it on and off.
  `enable()` builds the popup and adds the hooks (kept in a list and removed with `hot.removeHook()`) and the
  listeners (its own `EventManager`, whose context is the instance, so `clear()` removes only its listeners);
  `disable()` removes all of them and the popup. Both return when there is nothing to do, so a repeated
  `validationMessages: true` keeps one popup.
- Its styles are a core component (`styles/components/core/_validation-messages.scss`).

## What it owns and what it does not

- **Core owns the message.** A validator may answer `callback(false, 'Enter a number from 1 to 100')`, or with the
  object form `callback(false, { title: 'Quantity', description: 'Qty must be 1 to 100' })`. The answer in
  `core.ts` (`validateCell`) resolves the message after `afterValidate`: the callback's message, or else the
  cascading `validationMessage` option (a string, an object, or a function of the value and the cell meta that
  returns either; types `ValidationMessage` and `ValidationMessageObject` in `core/settings.ts`).
  `readValidationMessage()` reads every form into `{ description, title? }`: an empty string, or an object with an
  empty or missing `description`, is no message, and an empty `title` is no title. `writeInvalidReason()` writes the
  description on the cell meta as `invalidReason` (always a string) next to `valid`, and the title as
  `invalidReasonTitle` only when there is one; a message without a title removes `invalidReasonTitle`. Both are
  removed on every path that makes the cell valid (a valid answer, an `afterValidate` that flips to valid, the
  `allowInvalid: false` cancel, a cell with no validator, a row never created). Every path that persists or copies
  the reason (`persistValidationResult()`, `restoreValidity()`, the `validateCells` write-through) reads it back
  with `readInvalidReason()` and writes it with `writeInvalidReason()`, so the two properties never part. The
  option is not named `invalidReason` on purpose: a cell-level `validationMessage` option would be overwritten and
  deleted by the answer. `postAfterValidate` (an internal hook) gets the message as its 6th argument, as the
  `{ description, title? }` object (the hook system passes six arguments at most, so the title cannot be a 7th).
- **The popup owns only the UI**: one popup in `hot.rootPortalElement` (`.htValidationMessage` with a
  `.htValidationMessage__title` child that reads the message's `invalidReasonTitle` (`getTitle()`), or "Error"
  (`ValidationMessages:title`) when it has none, and a
  `.htValidationMessage__message` child under it), `role="tooltip"`, id `<guid>-validation-message`, and the `aria-errormessage`
  link from the anchored cell to it. Core's `aria-invalid` on the cell stays as it is.
- **One message slot per cell.** A cell whose value in the Formulas engine is an error (an object with `type`, the
  test `hyperformula-ui`'s `cellErrorMessage()` uses) gets no popup, because FormulaBuilder's error popup covers it.
  The check reads the engine through `hot.getPlugin('formulas')`, so it works with or without FormulaBuilder.

## Behavior (the port of `ErrorPopup`)

- **Two sources, tracked apart** (`PopupCellSources`, `utils/ui/popup/cellSources.ts`, shared with the Comments
  editor): the invalid cell under the pointer (`mouseover`/`mouseout` on `hot.rootElement`) and
  the one that holds the focus (`focusin`/`focusout`; the grid focuses the selected cell). The focus opens the popup
  at once, as `ErrorPopup` does. The pointer opens it after the Comments `displayDelay` (see Divergences). A "marked cell" is a `TD` of this grid that `getMessage()` answers for
  (hyperformula-ui marks its cells with `data-hfe-error`; this grid has no marker attribute).
- **Leaving**: a `relatedTarget` inside another invalid cell, the popup, or the shown comment box of the cell keeps the
  popup. Otherwise the source is cleared and the popup moves to the cell the other source still holds, or closes. The
  popup root and the observed comment box listen for `mouseout` too, and the root for `focusout`. A pointer leave
  waits the Comments hide delay first; a `mouseover` on a marked cell, the popup or the comment box cancels it.
- **Escape** (a capture-phase `keydown` on the window) closes a shown popup, calls `preventDefault()` and
  `stopPropagation()`, and keeps that cell closed until the pointer and the focus have both left it. It is not taken
  while a cell editor is open (the rejected edit's Escape cancels the edit), while an IME composes, or while the focus
  is on an element outside `hot.rootElement` (a menu, a dialog, the comment field, a field of the page). The
  guard is `isPopupEscape()` (`utils/ui/popup/hoverPopup.ts`), which the Comments editor uses too. That last
  rule is not in `ErrorPopup`: a window capture listener that stops the key would kill those surfaces' own Escape.
- **Scroll**: a capture-phase `scroll` on the window and on the shadow root that holds the grid, coalesced to one
  animation frame, places the popup again, or closes it when its cell is no longer rendered
  (`followScrollInFrames()` in `utils/ui/popup/hoverPopup.ts`, shared with the Comments editor). A render
  (`afterRender`) refreshes the popup too.
- **Placement**: `utils/ui/popup/placement/errorPopup.ts`, the port of `EndViewportAnchoredStrategy` and
  `resolveLimit()`: top-aligned with the cell at its inline end, flipped to the other side when it leaves the limit,
  then kept 12px inside the limit, with `max-width` and `max-height` capped to the room. The limit is the grid root's
  box cut to the viewport. The popup is `position: fixed`, in viewport coordinates.
- **Stacking: the popup leads.** It always takes the cell position, as with no comment, and reports itself through
  `setLeadCellPopup()` (`utils/ui/popup/leadCellPopup.ts`) after each placement and on close. The Comments editor
  of the same cell stacks under it on the same inline-start edge, `--ht-gap-size` apart (read with
  `stylesHandler.getResolvedLength()`: 4px in main, 6px in horizon, 2px in classic; 0 when the theme declares
  none), or above it when there is no room below. The two never overlap while the viewport has room: with no room
  under or over the popup inside the grid's box (a grid of a few rows), the same is tried inside the viewport, then
  beside it (inline end, then inline start, top-aligned), and only then is the comment box clamped to the viewport
  (`computeStackedErrorPopupPosition()`, `../../plugins/comments/AGENTS.md`). `ErrorPopup` never stacks, so that order is ours.
  When the popup closes the comment box goes back to the cell position; when the comment box closes the popup stays.
- **A popup larger than the grid's box** takes the viewport as its limit, so it is not clamped over the column
  headers of a small grid while the page has room. `ErrorPopup` keeps to the grid's box there.
- **Rejected edit** (`allowInvalid: false`): the popup anchors to the edited cell while the editor stays open, ignores
  the pointer and the focus leaving (the focus is in the editor's field), and closes when the edit ends, through the
  editor's finish listener.

## Divergences from `ErrorPopup` the user asked for

- **Pointer show delay**: the comment box opens after Comments' `displayDelay` (`DisplaySwitch`), so the popup
  waits as long and both appear together. The delay is `hot.getPlugin('comments').getSetting('displayDelay')` while
  Comments is on, 250ms (Comments' default) otherwise. The focus path keeps `ErrorPopup`'s instant show, and the
  comment box of a focused cell opens at once too, so both stack on a keyboard selection as on a hover.
- **Pointer hide delay**: Comments hides its box 250ms after the pointer left (`DEFAULT_HIDE_DELAY` of its display
  switch). The popup waits as long, so stacked popups close together. The same grace lets the pointer cross the gap
  between the popup and the comment box: across the gap `relatedTarget` is the cell or the grid under it, which is
  not part of either popup, and the next `mouseover` on the other popup cancels the pending leave. Treating the gap
  itself as a bridge was not possible: it is no element.

## Traps

- **The grid reuses cell elements, and Walkontable clears every `aria-*` attribute of a cell it repaints**
  (`prepareCellAriaAttributes` in `3rdparty/walkontable/src/render/cells.ts`). So the anchored cell is kept as visual
  coordinates, never as an element: `hot.getCell(row, col, true)` finds it again on every placement, and the
  `afterRender` refresh writes `aria-errormessage` again after a repaint.
- The rejected-edit state cannot come from the cell meta: the `allowInvalid: false` cancel sets `valid = true` and
  removes `invalidReason` and `invalidReasonTitle` before `postAfterValidate` runs, so the popup keeps the message
  and its title itself.
- **Comments hid its box when the pointer moved onto this popup** (its document `mouseover` arms the hide for any
  target that is not a commented cell). The popup carries `HOVER_BRIDGE_ATTRIBUTE` (`utils/ui/popup/marker.ts`), and
  Comments' `#onMouseOver` keeps its box for a target inside such an element. The popup's own `mousedown` stops the
  event, so Comments' `mousedown` hide never sees it.
- The popup's `mousedown` is prevented, as hyperformula-ui's `BasePopup` does, so the message text cannot be selected.
- `z-index` is `ErrorPopup`'s 1000, under the Comments editor (1059). Stacked popups do not overlap while the viewport
  has room; in the last fallback (clamped to the viewport) the comment box covers the popup.

## Shortcuts (proof of concept)

- Comments has no show or hide hook, so the popup watches the comment box's `style` (and its field's) with a
  `MutationObserver`, and reads `range` and `getEditorInputElement()` of the Comments plugin. The box is watched for
  the pointer crossing between it and the popup; the popup's place no longer depends on it.
- The editor's own `EDITOR_VALUE_REJECTED` announcement is left as it is; the message is not appended to it.
- The title phrase is English ("Error") in every language file; translations are missing.
- **The look is `ErrorPopup`'s, so a user cannot tell the two apart**: "Error" in the error color and the grid's font
  size, then the message in 12px, 16px line height, secondary text color. The 12px and 16px are the package's own
  literal values, copied: no Handsontable variable resolves to them in every theme. The package sets no weight and
  inherits the page's; the popup sets 400, the weight of a page that sets none.
  `overflow-wrap` is left at `normal`, as the package leaves it, so a long word overflows the 280px box in both.
- Both delays come from `utils/ui/popup/hoverPopup.ts` (`POPUP_HOVER_SHOW_DELAY`, `POPUP_HOVER_HIDE_DELAY`), which
  Comments' `DisplaySwitch` reads too.
- No Playwright spec yet: the behavior is pinned in jsdom with stubbed boxes.

## Accessibility notes

- The message is reached through `aria-errormessage`, which screen readers support unevenly; some read nothing.
- The first version added the message to the cell's description (`aria-describedby`), so a reader read it with the
  cell without opening anything. That part was removed to follow `ErrorPopup`; a reader that ignores
  `aria-errormessage` now gets only `aria-invalid`.

Pinned by `__tests__/validationMessages.unit.js`, `__tests__/stackOrder.unit.js` (the demo page's boxes),
`__tests__/validationMessagesStyles.unit.js`, `../../utils/ui/popup/__tests__/leadCellPopup.unit.ts`, and
`../../utils/ui/popup/placement/__tests__/errorPopup.unit.ts`.
