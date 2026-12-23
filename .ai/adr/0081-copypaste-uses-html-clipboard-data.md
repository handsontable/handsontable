# 0081. Make the CopyPaste plugin read and write text/html clipboard data through a focusable element

- Status: Accepted (reconstructed from history)
- Date: 2018-10-04
- Evidence:
  - a9bdde3d6b "CopyPaste plugin should support HTML clipboard data. (#5390)" (2018-10-04)
  - #5390 "CopyPaste plugin should support HTML clipboard data."
  - #4931 "CopyPaste plugin should support `text/html` data type"
  - Release notes 6.1.0
  - 4cdc4b654f "&<> characters should not be parsed into HTML entities (#6424)" (2019-11-07)
  - 6.1.0 and later 7.1.0 release notes (HTML table helpers)

## Context

Issue #4931 lists about 15 open problems with copy and paste, mostly paste from Excel and Google Sheets and copy of entire rows or columns. It proposes to "copy values as `text/html` (except IE) and `text/plain`" and to "parse pasted values from `text/html` (except IE) and `text/plain`". It excludes one item that needs `populateFromArray` to be refactored.

## Decision

Handle the browser's `copy`, `cut`, and `paste` events on a focused element and put both `text/plain` and `text/html` on the clipboard. Parse pasted HTML tables back into arrays.

## How it works (as built then)

- `src/plugins/copyPaste/utils.js` exports `arrayToTable` and `tableToArray`.
- The plugin's `getOrCreateFocusableElement` keeps focus on a hidden textarea, or on the active editor's textarea, so the browser fires clipboard events. Commit message: "New way of a force focus on editable element".
- `copy` and `cut` handlers call `event.clipboardData.setData('text/plain', ...)` and `setData('text/html', arrayToTable(...))`. For IE, `window.clipboardData.setData('Text', ...)` is used instead.
- `paste` accepts `pastableText` and `pastableHtml`, and falls back to plain text when HTML is absent.
- New hooks `beforeOnCellMouseUp` and `afterOnCellMouseUp` are added to `src/pluginHooks.js`; they are used to keep focus after a click on a cell or header.

## Alternatives considered

Not recorded in the history. The issue notes that IE needed a workaround and keeps an inline-table copy path for it ("Added: support for copying inline table in IE").

## Consequences

- Release 6.1.0 lists thirteen fixed copy and paste bugs from the issue, including paste from Excel on Safari and copying read-only first cells.
- Release 7.1.0 builds on the same table parsing: `Handsontable.helper.htmlToGridSettings` and `instance.toTableElement` (PR #5684). Fixes continued for HTML entities in pasted text (#6424, 2019-11-07).
- In 2019 a `uiContainer` option for the plugin was added so its DOM elements can be placed in an iframe (release 7.3.0).

## Open questions / not recorded

- Why a hidden textarea was chosen over a `contenteditable` element or the Clipboard API. Not recorded in the history.
