# 0083. Use the root element's document and window instead of global document and window

- Status: Accepted (reconstructed from history)
- Date: 2019-01-25
- Evidence:
  - 43f7ce1d9e "Handsontable should work properly in <iframe> (#5723)" (2019-01-25)
  - 9e65b173c5 "Update element.js to use relative document (#5744)" (2019-01-28)
  - #5723 "Handsontable should work properly in <iframe>"; issue #5686
  - Release notes 7.0.0: "Added support for creating a Handsontable instance inside an `iframe` when the instance is initialized outside of it. (#5686, #5744)"
  - Release notes 7.3.0 (`uiContainer` option for the context menu and CopyPaste)
  - 9e8b832404 "Refactor Walkontable table renderers (#6089)" (2019-07-25; uses the same pattern)

## Context

Pull request #5723 states the problem: "Currently, we use global `window` and `document` to do every DOM operation what could make for bugs." A grid created in an element that belongs to an iframe, from a script outside the iframe, created its elements in the wrong document.

## Decision

Take the document and window from the root element (`rootElement.ownerDocument` and its `defaultView`) and pass them wherever DOM work is done. Forbid the globals `window` and `document` with a lint rule.

## How it works (as built then)

- `src/core.js` sets `this.rootDocument = rootElement.ownerDocument` and `this.rootWindow = this.rootDocument.defaultView`.
- DOM helpers (`src/helpers/dom/element.js`, `event.js`, `feature.js`) take the document or window as the last argument ("window/document as a context as the last argument in helpers", commit message). Walkontable (`border.js`, `overlay/*.js`, `table.js`, `viewport.js`, `scroll.js`), editors, `eventManager.js`, and most plugins are changed.
- `.eslintrc.js` adds `"window"` and `"document"` to `no-restricted-globals`, next to the existing `Handsontable` and `console` entries.
- `handsontable.d.ts` gains the new properties and helper signatures.

## Alternatives considered

Not recorded in the history. The pull request links a JSFiddle example as its test.

## Consequences

- Every new helper has to accept a document or window argument. The lint rule makes the constraint visible in review.
- Popup elements of plugins still had to be placed deliberately: release 7.3.0 adds `uiContainer` to the Context Menu and CopyPaste plugins for use "inside of an iframe or some other content-trimming context".
- The public helper `Handsontable.helper.htmlToGridSettings(element, rootDocument?)` (7.1.0) follows the same convention.

## Open questions / not recorded

- Whether other embedding cases (shadow DOM, for example) were considered. Not recorded in the history.
