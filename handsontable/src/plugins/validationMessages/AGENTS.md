# ValidationMessages – the message of an invalid cell, next to the cell

Proof of concept. Shows why a cell's value is invalid in a small read-only popup, and adds the same text to the cell's
description for screen readers.

## What it owns and what it does not

- **Core owns the message.** A validator may answer `callback(false, 'Enter a number from 1 to 100')`. The answer in
  `core.ts` (`validateCell`) resolves the message after `afterValidate`: the callback's text, or else the cascading
  `validationMessage` option (a string, or `(value, cellProperties) => string`). It writes it on the cell meta as
  `invalidReason` next to `valid`, and removes it on every path that makes the cell valid (a valid answer, an
  `afterValidate` that flips to valid, the `allowInvalid: false` cancel, a cell with no validator, a row never
  created). The option is not named `invalidReason` on purpose: a cell-level `validationMessage` option would be
  overwritten and deleted by the answer. `postAfterValidate` (an internal hook) gets the message as its 6th argument.
- **The plugin owns only the UI**: the popup in `hot.rootPortalElement` (`.htValidationMessage`, `aria-hidden`), and the
  `CELL_DESCRIPTION_RANK.VALIDATION` part (`utils/cellDescription/`).
- **When it shows**, in this order: a value an `allowInvalid: false` validator rejected while the editor stays open
  (kept from `postAfterValidate`, dropped once the editor closes or moves), then the hovered cell (after
  `displayDelay`, through Comments' `DisplaySwitch`), then the focused cell of the selection. It hides on
  `afterScroll`, like Comments.
- **One message slot per cell.** A cell whose value in the Formulas engine is an error (an object with `type`, the
  test `hyperformula-ui`'s `cellErrorMessage()` uses) gets no popup and no description part, because FormulaBuilder's
  error popup and its `aria-invalid` cover it. The check reads the engine through `hot.getPlugin('formulas')`, so it
  works with or without FormulaBuilder.

## Traps

- The rejected-edit state cannot come from the cell meta: the `allowInvalid: false` cancel sets `valid = true` before
  `postAfterValidate` runs, so the plugin keeps the message itself.
- The plugin imports `DisplaySwitch` and `clampPositionToViewport` from `plugins/comments/`. That breaks the
  no-cross-plugin-import rule and is a PoC shortcut: a real version moves both to `utils/`.
- The editor's own `EDITOR_VALUE_REJECTED` announcement is left as it is; the message is not appended to it.

Pinned by `__tests__/validationMessages.unit.js`.
