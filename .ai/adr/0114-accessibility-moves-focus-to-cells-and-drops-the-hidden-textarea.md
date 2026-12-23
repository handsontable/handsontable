# 0114. Browser focus moves to the cell, and clipboard access uses the Clipboard API

- Status: Accepted (reconstructed from history)
- Date: 2023-10-24
- Evidence:
  - b0a4ea2f57 "[WIP] Epic branch for accessibility (#10242)" (2023-10-24)
  - a8feb14f38 "Rename `disableTabNavigation` to `tabNavigation`. (#10585)" (2023-11-15)
  - a417c2b159 "Revert most of #10540, modify where `aria-selected` gets applied. (#10605)" (2023-11-24)
  - 44acfeab41 "Screen reader improvements (#10607)" (2023-11-27)
  - #10242, #10342, #10585, #10605, #10607 and other pull requests on the epic branch
  - CHANGELOG 14.0.0 (breaking changes); migration guide 13.1 to 14.0

## Context

Handsontable kept browser focus on a hidden `TEXTAREA` so that copy, paste, and key events worked. A screen reader reads the focused element, so it could not read the active cell.

## Decision

Move browser focus to the selected cell or header `TD` element. Remove the CopyPaste focusable element and use the Clipboard API. Add ARIA attributes and a focus manager.

## How it works (as built then)

- New modules: `src/focusManager.js`, `core/focusCatcher/` (`index.js`, `focusDetector.js`), `helpers/a11y.js`, and tests under `src/__tests__/a11y/`.
- Fast edit (typing into a selected cell) breaks for input method editor users when focus is not on a text input. The `imeFastEdit` option switches focus to the editor after a short delay (about 50 ms by default).
- Options `navigableHeaders` and `tabNavigation` let keyboard users move through headers and out of the grid with Tab. `disableTabNavigation` was renamed to `tabNavigation` (#10585).
- Keyboard shortcuts for headers and menus, new selection hooks, and `beforeColumnWrap` and `beforeRowWrap` hooks were added. A `select` cell type and renderer were added.
- Breaking visual and behavior changes in the changelog: colors for invalid cells, the "select all" behavior, and filtering dropdown navigation.
- Follow-ups in November 2023 reverted part of one change (#10605) and added screen reader improvements (#10607).

## Alternatives considered

Not recorded in the history. The `imeFastEdit` option is a mitigation for a known cost of the chosen design.

## Consequences

- Breaking in 14.0.0: code that relied on the focusable element must change.
- Test helpers had to ignore attributes (`toMatchHTML` extended).
- The epic merged as one commit labeled WIP, then needed fixes within weeks. Inferred from the order of commits.

## Open questions / not recorded

- Which assistive technologies were tested. Not recorded in the history.
