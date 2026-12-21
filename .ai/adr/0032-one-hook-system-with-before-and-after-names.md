# 0032. Use one hook system for option callbacks and plugin hooks

- Status: Accepted (reconstructed from history)
- Date: 2013-04-17
- Evidence:
  - 2e16d65bcf "feature: new interfaces" (2013-04-17)
  - e7f7edd59f "feature: new interfaces - rewrite of callbacks" (2013-04-19)
  - 0379c4509d "feature: new callbacks" (2013-04-23)
  - 49f650b599 "rename addOnceHook => addHookOnce" (2013-05-06)
  - 2de10ae7e5 "rename onSelection* to afterSelection*" (2013-05-08)
  - f8e32f15d1 "Handsontable 0.9.0-beta2" (2013-05-15; `on*` options renamed to `after*`)
  - 9d259171e0 "new PluginHooks interface + bugfix for #749" (2013-06-06)
  - 1a64e1b17b "Fixed new API methods (addHook, addHookOnce, removeHook, runHooks, runHooksAndReturn) to manipulate local hooks." (2013-07-08)
  - 20983d1d8b "Two handler queues: 'persistent' and 'once' are now one queue. Handler queue processing can now be arborted by returning "false" in handler function" (2013-10-14)
  - CHANGELOG 0.9.0-beta1, 0.9.0-beta2, 0.10.0-beta2 (row and column removal can be aborted through `beforeRemoveRow` and `beforeRemoveCol`, #962)

## Context

Two mechanisms existed. Options such as `onChange` were callbacks in the settings. Plugins used the global `Handsontable.PluginHooks` list (see the plugin record). Callbacks had no "before" counterpart that could cancel an action.

## Decision

Give each instance a `hooks` map with `addHook`, `removeHook` and `runHooks`. Treat a settings option whose name is a hook as a hook registration. Name hooks `before*` and `after*`.

## How it works (as built then)

- At 2e16d65bcf `runHooks` also calls the global `Handsontable.PluginHooks.run`. In `updateSettings`, an option named in `hooks` goes to `addHook`, not to the settings store.
- 9d259171e0 adds `Handsontable.PluginHookClass` with `add`, `once` and `remove`, and a `legacy` map from old names (`onChange`) to new names (`afterChange`).
- From 20983d1d8b a handler that returns `false` stops the queue, so `before*` hooks can cancel.

## Alternatives considered

Not recorded in the history.

## Consequences

- The `on*` names break in 0.9.0-beta2, softened by the `legacy` map. Inferred from the map.
- Hook names became public API. Later records and releases add many more.

## Open questions / not recorded

- Why the rename was done in two steps. Not recorded in the history.
