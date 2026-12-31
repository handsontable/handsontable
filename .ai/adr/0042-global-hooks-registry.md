# 0042. Register hooks in a global `Handsontable.hooks` registry that plugins can extend

- Status: Accepted (reconstructed from history)
- Date: 2014-02-25
- Evidence:
  - a979daa89c (2014-02-25; first commit of the hooks registry work, first contained in tag 0.11.0-beta1)
  - bd7e9a15a0 (follow-up in the same series)
  - 6efa54e04c "remove one unneccessary API instance.hooks"
  - 2876764bd8 merge of `feature/0.11/pluginHooksRegister` (2014-03-31)
  - 1192ac446d "Merge PluginHooks run/execute methods. #2049" (2015-01-13)

## Context

Before this change, hooks lived on `Handsontable.PluginHooks`.
Plugins could call hooks but had no way to declare new ones.
Inferred from the branch name `pluginHooksRegister`: the goal was to let a plugin add its own hook names to the list that the core knows about.

## Decision

Expose one global object, `Handsontable.hooks`.
It keeps the list of known hook names and offers `register`, `deregister`, `isRegistered`, and `getRegistered`.
A plugin registers its own hooks when it loads.

## How it works (as built then)

- The registry is a property of the `Handsontable` namespace, not of a table instance. All instances share the same list of names.
- Hook callbacks are still added per instance or globally through the same object.
- The commit "remove one unneccessary API instance.hooks" (6efa54e04c) removed a duplicate entry point on the instance, so the global object became the single place for registration.
- In January 2015 the `run` and `execute` methods were merged (1192ac446d, issue #2049). The history shows the merge; the subject does not say why two methods existed.

## Alternatives considered

- Keep the closed list under `PluginHooks`. This was the previous state. Not recorded in the history as a rejected option.
- No other alternative is named in the commits or the merge.

## Consequences

- Later plugins (comments, context menu, and the ES6 plugins of 2015) declare hooks through this registry. Confirmed at tag 0.20.2: `columnSorting.js` and `contextMenu.js` call `Handsontable.hooks.register(...)` for their own hooks.
- The name `PluginHooks` is gone from the public API after 0.11.0.

## Open questions / not recorded

- Whether a deprecation alias for `PluginHooks` was kept. Not recorded in the history.
- The exact reason for the rename. Not recorded in the history.
