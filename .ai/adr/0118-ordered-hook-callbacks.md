# 0118. Let hook callbacks declare an order index

- Status: Accepted (reconstructed from history)
- Date: 2024-05-15
- Evidence:
  - f0b9f34ee6 "Allow ordering of the hook callbacks. (#10970)" (2024-05-15)
  - #10970 "Allow ordering of the hook callbacks."
  - CHANGELOG 14.4.0: "Added an option to change the order of hook callbacks. #10970"

## Context

Hook callbacks ran in the order in which they were added. When two plugins hooked the same event and needed a fixed sequence, the registration order of the plugins decided the result. The PR names one concrete case: a test for `manualColumnResize` together with `nestedHeaders`, tracked in a private issue (handsontable/dev-handsontable#770, not read).

## Decision

Add an optional integer "order index" to `Hooks#add` and `Hooks#once`, and keep each hook's callbacks sorted by it. The default index is `0`. The PR text gives the rules:

- An index below 0 puts the callback before the others. `-1` runs after `-2`, `-3` and so on, and before `0` and above.
- An index of 0 or no index puts the callback between the negative and the positive indexes.
- An index above 0 puts the callback after the others.

## How it works (as built then)

- `handsontable/src/pluginHooks.js`: `add(key, callback, context, orderIndex)` and `once(...)` take the new argument. A `WeakMap` named `callbackOrder` holds a per-hook map from order index to callbacks. `setCallbackOrderIndex` normalizes a non-integer index to `0`, and `orderBucketByOrderIndex` rebuilds the callback list.
- `handsontable/src/plugins/base/base.js`: `addHook` accepts the index, so plugins can use it. `hiddenColumns` and `manualColumnResize` were adjusted in the same commit.
- Typings: `types/core.d.ts`, `types/pluginHooks.d.ts`, `types/plugins/base/base.d.ts`.
- Callbacks with the same index keep insertion order (they are appended to the same list in the map).

## Alternatives considered

Not recorded in the history.

## Consequences

- The behavior is not breaking: code that passes no index behaves as before.
- Order between plugins is now explicit in code at the `addHook` call, not implied by plugin registration.

## Open questions / not recorded

- Which built-in plugins rely on non-zero indexes at the end of the period. Not checked.
