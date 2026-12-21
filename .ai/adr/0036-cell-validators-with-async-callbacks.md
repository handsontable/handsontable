# 0036. Validate cell values with validators that report through a callback

- Status: Accepted (reconstructed from history)
- Date: 2013-06-06
- Evidence:
  - e691159b1a "feature: validation of changes" (2013-06-06)
  - b561724399 "validator - callback instead of return; this pointing to cellProperties" (2013-06-06)
  - 9f74d709aa "validator can reject changes" (2013-06-07)
  - c49ba332f9 "cache cellProperties in priv.cellSettings; run all validators at first render; update all tests that assumed validators are ran only after cell..." (2013-06-10)
  - ee7a13168a "Handsontable 0.9.5" (2013-06-15)
  - 16ace34917 "feature: TextEditor async validation (editor stays open until value is validated)" (2013-07-10)
  - 2a86f60be4 "All validators are now asynchronous. (autocomplete tests disabled due to upcoming switch to new editor)" (2013-09-13)
  - 227d7991c7 "Cell value is not validated if editing has been canceled." (2013-12-04)
  - CHANGELOG 0.9.5

## Context

Before June 2013 the grid accepted any value typed into a cell. The first commit adds validation of changes. The same day a second commit moves the result from a return value to a callback.

## Decision

A validator receives the value and a callback and calls `callback(true|false)`. The result can be given later, which allows server checks.

## How it works (as built then)

- Options: `validator` and `allowInvalid`. Hooks: `beforeValidate` and `afterValidate`.
- `this` in a validator points to the cell properties (b561724399).
- A rejected change is not written (9f74d709aa). With `allowInvalid`, an invalid value is kept and the cell gets the class `htInvalid`.
- All validators run on the first render (c49ba332f9), which is why cell properties are cached in `priv.cellSettings`.
- The text editor stays open until the callback fires (16ace34917).
- `numericValidator.js` is one built-in validator.

## Alternatives considered

The first commit used a return value and was replaced the same day. Other options: Not recorded in the history.

## Consequences

- Validation is asynchronous even for local rules from 2a86f60be4 on, so changes are written after a callback.
- Running all validators at render adds work to the first render. Inferred from c49ba332f9.
- Cancelled edits skip validation (227d7991c7).

## Open questions / not recorded

- Why the team made all validators asynchronous. Not recorded in the history. The commit mentions an upcoming editor change.
