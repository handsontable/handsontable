# Validation message popup (`validationMessages`)

Core, not a plugin. `installValidationMessages()` runs once per root instance (in `core.ts`, after the selection announcer), and `syncWithSettings()` turns the popup on and off with the `validationMessages` option on every `updateSettings()`. The option defaults to `false`; with it off nothing is built and no hook or listener is added.

## Files

| File | Holds |
|---|---|
| `message.ts` | Pure: reads a message (`string`, `{ title, description }`, or a function option), resolves the validator's message against the `validationMessage` option, and reads and writes `invalidReason` / `invalidReasonTitle` on the cell meta |
| `validationMessages.ts` | The controller: the popup element, its sources (pointer, selection, rejected edit), Escape, the scroll rule, and the ARIA link |
| `index.ts` | Re-exports for `core.ts` |

## The message lives in the cell meta

`core.ts` writes `invalidReason` (and `invalidReasonTitle` when the message has a title) beside `valid: false`, and removes both on every path that clears `valid`: a valid answer, a cell with no validator, the `allowInvalid: false` cancel, pending row metas, and the `validateCells()` write-through. The meta properties are written whether the popup is on or off, so an application can read them. `postAfterValidate` carries the resolved message as its sixth argument, because a value an `allowInvalid: false` validator rejected never reaches the meta (the cell keeps its valid value): the controller keeps that message as `#rejected` for as long as the editor stays open on the cell.

## Traps

- **The ARIA link names a copy in the grid root, never the popup.** The popup sits in `rootPortalElement` on `document.body`, so its id does not resolve from a cell inside a shadow root. The cell points at a `span` in `hot.rootElement` (`<guid>-validation-message`) that holds the popup's title and message; the visual popup stays in the portal and carries no id. Unlike the `utils/cellDescription/` elements, the copy must NOT carry `hidden` while a cell links it: axe fails `aria-valid-attr-value` (critical) when `aria-errormessage` names a hidden element. It is visually hidden (`.htValidationMessageText`, the `visually-hidden` mixin) while linked and gets `hidden` once no cell links it, so a reader's browse mode does not read a stale message. The id must not start with the cell description prefix, or `applyCellDescription()` drops it on the next paint.
- **The link goes on the topmost cell** (`getCell(row, col, true)`): with a frozen column the master cell sits hidden under the clone, and the focus moves to the clone. The controller keeps the element it linked and unlinks that one, since the cell drawn on top can change between two renders.
- **A repaint clears the cell's ARIA attributes.** The link (`aria-errormessage` and the copy's id at the end of `aria-describedby`) is written again in `afterRender`. `aria-describedby` keeps the column header reference and the cell description (`utils/cellDescription/`), which in turn keeps tokens it does not own, so the order is header, description, message.
- **`aria-errormessage` alone fails axe** (`aria-valid-attr-value`): axe 4.14 asks that the referenced message also reach a reader through a technique that announces it. The `aria-describedby` token is that technique, and the `validation-message` page of `tests/a11y/pages.mjs` pins it.
- **Escape is not consumed.** The listener is a window capture `keydown` that never calls `preventDefault()` or `stopPropagation()`; the page still receives the key, and the grid still runs its own Escape. It does nothing while an editor is open or a rejected edit is shown, so Escape keeps cancelling the edit. Its scope follows the Comments plugin with two grids on a page: a popup the pointer opened hides on any Escape, as a hover comment does from its document listener, and a popup the selection or an edit opened hides only while its own grid `isListening()`, as a focused comment's Escape runs only in the listening grid's shortcut context.
- **A hidden popup keeps no hover grace.** `mouseout` drops the pointer source at once while the popup is hidden, so an Escape suppression ends when the pointer leaves the cell, not 250 ms later.
- **Timers go through `hot._registerTimeout()`** and are cleared with `rootWindow.clearTimeout()`.
- **The scroll rule is the follower's**, not the controller's: `createPopupFollower({ cellPopup })` in `utils/ui/popup/follower.ts` closes a hover-opened popup on the grid's own scroll and makes a keyboard- or edit-opened one follow its cell until the cell leaves the view (`decideCellPopupScroll()`). On a window scroll or a resize a hover-opened popup follows its cell even out of the view, as a comment shown by the pointer does; the pointer leaving the cell (`mouseout`, which the browser sends when the page moves under a resting pointer) closes it after the hover delay.
- **The placement is `computeCellPopupPosition()`** (`utils/ui/popup/placement/cellPopup.ts`): inline end of the cell, top aligned, flipped to the inline start, kept inside the grid's box cut to the viewport. The popup is `position: fixed`, so the written offsets subtract `getFixedContainingBlockRect()`.
- **No theme token of its own, and only Formula Builder colors.** The stylesheet (`styles/components/core/_validation-messages.scss`) takes each color from the Formula Builder error popup (hyperformula-ui `src/styles/error.scss`, mapped in `styles/components/plugins/_formula-builder.scss`): the title and the inline-start accent in `var(--hfe-color-error, #fa4d56)` (no `--ht-*` token holds that value; `--ht-notification-error-accent` is `#fa4d32`), the message in `--ht-foreground-secondary-color`, the background in `--ht-cell-editor-background-color`. Do not add a color value. The title in `#fa4d56` is below 4.5:1 on a white background (axe `color-contrast` on `.htValidationMessage__title`); that is a known open finding, not baselined.

## Tests

- Unit: `__tests__/message.unit.ts`, `__tests__/cellMeta.unit.js`, `__tests__/controller.unit.js` (turning the option off, destroy, the editor finish listener); the follower rule in `utils/ui/popup/__tests__/follower.unit.ts`; the placement in `utils/ui/popup/placement/__tests__/cellPopup.unit.ts`; the sources in `utils/ui/popup/__tests__/cellSources.unit.ts`.
- E2E: `tests/e2e/validation-messages.spec.ts` (fixture `tests/fixtures/demo/validation-messages.html` with `?messages=on|off|default`, `?shadow=on`, `?fixedStart=1`, `?second=on`; page object `ValidationMessagesPage.ts`), `THEMES_TAG`.
- A11y: the `validation-message` page of the axe catalog, and the `validation-message` screen reader scenario.
