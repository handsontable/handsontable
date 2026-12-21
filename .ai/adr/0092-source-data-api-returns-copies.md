# 0092. Make the source data getters return copies and add the modifySourceData hook

- Status: Accepted (reconstructed from history)
- Date: 2020-03-10
- Evidence:
  - 7f4cc8bd1c "Add `modifySourceData` hook and rearrange the source data API. (#6678)" (2020-03-10)
  - #6678; issues #6664 and #6512
  - `CHANGELOG.md` 8.0.0 (breaking changes list)

## Context

The `getSourceData*` methods returned references to the source data objects. The pull request says that "for #6512 to work, the `modifySourceData` hook needed to be added". The history read for this record does not describe issue #6512 beyond this sentence.

## Decision

All source data getters return a copy of the data, passed through the `modifySourceData` and `modifyRowData` hooks. A new hook, `modifySourceData`, works like `modifyData` but for the source data.

## How it works (as built then)

- Affected getters: `getSourceData`, `getSourceDataAtCell`, `getSourceDataAtRow`, `getSourceDataAtCol`, `getSourceDataArray`.
- `getSourceData()` with no arguments returns a clone of the entire dataset. With a row and column range, such as `getSourceData(0, 0, 10, 10)`, it returns only data connected to the columns in `columns` or `dataSchema`.
- On the setter side, the commit removes `setSourceDataAtRowProp` and changes `setSourceDataAtCell` to accept either one cell or an array of changes (from the commit message and type definitions).
- Plugin code and test cases that relied on references were rewritten.
- The pull request marks the change as both a new feature and a breaking change.

## Alternatives considered

Not recorded in the history.

## Consequences

- Code that mutated data through the returned reference stops working; this is why the change is in the 8.0.0 breaking list.
- Every getter call now copies data, which costs memory and time on large sources (inference; no measurement in the history).
- Plugins can transform the source data on read through one hook.

## Open questions / not recorded

- The use case behind #6512.
- Any performance numbers.
