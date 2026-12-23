# 0127. Pass visual row indexes to the modifyData hook

- Status: Accepted (reconstructed from history)
- Date: 2025-06-03
- Evidence:
  - 62dcb12f14 "Make `modifyData` hook arguments more consistent (#11501)" (2025-06-03)
  - #11501 (the PR says the change was first proposed in #11474 and postponed to the next major)
  - CHANGELOG 16.0.0 (listed as breaking)

## Context

The `modifyData` hook received a physical row index, while most hooks use visual indexes. The PR calls the arguments inconsistent. The change was held until a major release because it breaks callbacks.

## Decision

Pass the visual row index to `modifyData`.

## How it works (as built then)

- `dataMap.js` passes `row` (visual) in place of `physicalRow`.
- The hook docs in `hooks/constants.js` change from "Physical row index" to "Visual row index".
- The formulas plugin (`formulas.js`) is adjusted for the new argument.

## Alternatives considered

Keep physical indexes and add a new hook. Not recorded.

## Consequences

- Callbacks written for 15.x that treat the argument as physical give wrong results when rows are sorted, filtered, or moved. Inferred from the meaning of the two index types.
- The 16.0 changelog lists it as breaking.

## Open questions / not recorded

- Whether the migration guide covers it. Not checked.
