# 0139. Remove core-js, DOMPurify, numbro, moment.js and Pikaday from the runtime dependencies

- Status: Accepted (reconstructed from history)
- Date: 2026-02-13
- Evidence:
  - c9b594cc58 "Add a new `sanitizer` table option" (2026-02-13)
  - df6783b1d0 "Remove `core-js` from dependencies" (2026-02-16)
  - 5ec03da29f "Remove `devDependencies` field from prod package.json file" (2026-02-18)
  - 29e2b43ec6 "PRO-986: Remove numbro, moment, and pikaday dependencies; replace with native Intl APIs" (2026-06-10)
  - #12016, #12017, #12029, #12689
  - CHANGELOG 17.0.0: "**Breaking change**: Removed `core-js` from dependencies."
  - CHANGELOG 18.0.0: "**Breaking change**: Removed the numbro, moment.js, DOMPurify, and @handsontable/pikaday dependencies."

## Context

`handsontable/package.json` listed `@handsontable/pikaday`, `dompurify`, `moment` and `numbro` as dependencies, and `hyperformula` as an optional dependency. Babel used `useBuiltIns: 'usage'` with `core-js`. The deprecation of numbro, moment.js and Pikaday was announced in 17.0.0 (see the record on Intl formatting).

## Decision

Ship the package with no runtime dependencies, in two steps.

1. In 17.0: remove `core-js`, and add a `sanitizer` option so that applications choose the HTML sanitizer. The built-in DOMPurify path prints a one-time deprecation warning.
2. In 18.0: remove numbro, moment.js, Pikaday and DOMPurify. After this commit `"dependencies": {}` in `handsontable/package.json`.

## How it works (as built then)

- Browser targets are set once in `browser-targets.js` (Chrome 110, Firefox 110, Safari 14.1, Node 11 per #12017) and shared by Babel and ESLint. `eslint-plugin-compat` reports APIs outside that list.
- `setImmediate` was replaced by `queueMicrotask`; the internal `_registerImmediate` and `_clearImmediates` became `_registerMicrotask` and `_clearMicrotasks`.
- `sanitizer: (content, source) => string`, where `source` is `'innerHTML'` or `'CopyPaste.paste'`, is used wherever HTML is written to the DOM.
- In 18.0 the commit removed a DOMPurify dependency and replaced the stripping code with a linear depth-counter scan after a ReDoS finding in `stripTags` (commit message of 29e2b43ec6).
- The same package.json change removed `hyperformula` from `optionalDependencies`. The 17.0.0 changelog had announced that from 18.0 HyperFormula is installed separately and passed as `formulas: { engine: HyperFormula }`.

## Alternatives considered

- Keeping the libraries and updating them: not discussed in the history.
- #12689 states the motive as less bundle size, less supply-chain risk, and alignment with modern browsers. Measured numbers are not given.

## Consequences

- Applications that needed polyfills or DOMPurify add them themselves. The migration guide "migration-from-16.2-to-17.0" describes this for core-js and DOMPurify.
- Legacy `numericFormat.pattern`, `numericFormat.culture` and moment-style `dateFormat` strings now log warnings instead of formatting (#12689).

## Open questions / not recorded

- What the browser-support floor of #12017 meant for existing users. Not recorded in the history.
