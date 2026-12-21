# 0113. Deprecated hooks, methods, and options are removed in 13.0.0

- Status: Accepted (reconstructed from history)
- Date: 2023-06-13
- Evidence:
  - d5f6cbe864 "Remove the deprecated hooks, methods and options for `13.0.0`. (#10407)" (2023-06-13)
  - 711587b058 "Swapping `beforeChange` and `afterSetDataAtCell/afterSetDataAtRowProp` hooks order (#10231)" (2023-06-13)
  - #10407, #10231
  - CHANGELOG 13.0.0 (breaking changes); migration guide 12.4 to 13.0

## Context

Earlier versions marked several APIs as deprecated and said they would go in the next major release. 9.0.0 deprecated `beforeAutofillInsidePopulate` this way, yet it stayed through 10, 11, and 12.

## Decision

Remove, in 13.0.0, the APIs that carry a deprecation notice, and fix the order of two hook groups in the same release.

## How it works (as built then)

- Removed: the `beforeAutofillInsidePopulate` hook, `getFirstNotHiddenIndex` (use `getNearestNotHiddenIndex`), the `insert_row` and `insert_col` parameters of `alter()`, and the `direction` and `deltas` parameters of `populateFromArray`.
- Hook order: `beforeChange` now runs before `afterSetDataAtCell` and `afterSetDataAtRowProp`.

## Alternatives considered

Not recorded in the history.

## Consequences

- Applications must update before moving to 13.0.0. The migration guide lists replacements.
- The removal came four majors after the first notice for one hook, so the "next major release" promise was not kept. This is a fact from the dates; the reason is not recorded.

## Open questions / not recorded

- Why the removal waited until 13.0.0. Not recorded in the history.
