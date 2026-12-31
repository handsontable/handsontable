# 0101. View-level render hooks are renamed and getCellMeta results are cached per render

- Status: Accepted (reconstructed from history)
- Date: 2021-08-24
- Evidence:
  - e0c36706e2 "Improve the performance of the getCellMeta calls (#8629)" (2021-08-24)
  - e88e1cdcf1 "Change default values for `autoWrap{Row,Col}` options (#8675)" (2021-09-10)
  - fde8e96e99 "Change the default limit for copyable dataset sizes (#8676)" (2021-08-27)
  - a5e560c52a "Add default font size, color and family (#8681)" (2021-09-10)
  - #8629, #8632, issue #6303
  - CHANGELOG 10.0.0 (breaking changes)

## Context

`getCellMeta` runs the `cells` option and the `beforeGetCellMeta` and `afterGetCellMeta` hooks on every call. A render calls it many times for each cell. Issue #6303 reports the cost.
The hooks `beforeRender` and `afterRender` fired for each Walkontable render. PR #8632 says they reflected the Walkontable life cycle, not the Handsontable one.

## Decision

1. Cache cell meta for the length of one render cycle, in a new layer in the meta manager.
2. Rename the Walkontable-level hooks to `beforeViewRender` and `afterViewRender`. Reuse the old names for new hooks that fire once per Handsontable render cycle.

## How it works (as built then)

- `dataMap/metaManager/mods/dynamicCellMeta.js` stores results and clears the cache once per slow render cycle.
- The PR reports a speedup from about 1 percent to 50 percent or more, depending on the logic in `cells` and the get-meta hooks.
- Code that depends on `cells` returning fresh values inside one render cycle sees cached values.
- The same major version changed defaults: `autoWrapRow` and `autoWrapCol` from true to false, CopyPaste `rowsLimit` and `columnsLimit` from 1000 to Infinity, and the default font. The 10.0.0 changelog also lists a unification of the `controller` hook argument (#8591).

## Alternatives considered

Not recorded in the history.

## Consequences

- Breaking: code that listened to `beforeRender` or `afterRender` for view work must use the `*ViewRender` hooks. The migration guide 9.0 to 10.0 lists this.
- A later rename of `hot.view.wt` to `hot.view._wt` (12.0.0) continues the separation of the Walkontable layer from the public API.

## Open questions / not recorded

- Why the old hook names were reused instead of using new names. Not recorded in the history.
