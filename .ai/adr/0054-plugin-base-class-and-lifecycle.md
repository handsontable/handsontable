# 0054. Model plugins as classes with a base class, a registry, and an enable and disable lifecycle

- Status: Accepted (reconstructed from history)
- Date: 2015-02-09
- Evidence:
  - 17b6d92340 (2015-02-09; adds `src/plugins.js` and `src/plugins/base.js` with `BasePlugin`)
  - c0a139c36c (2015-07-06; adds enable and disable lifecycle; first contained in tag 0.16.0)
  - 81daef03a9, 7b3e582851, 95a8fd5f89 (`updatePlugin`)
  - c9b8fc2182, 31e8b51173 (ES6 rewrites of `manualColumnResize` and `manualRowResize`)
  - 7cd5d03273, 380286fc7e (column sorting rewrite)
  - 210c6a1f32 "move skeleton classes to another repo + add connections to base plugin class and registerPlugin method" (2015-10-16)
  - 62d09f24e4, 2e9b1e01bf

## Context

Plugins before 2015 were separate script files.
The history of that earlier shape is not part of this record.
The modularization work (see the ES6 record) needed a common shape.

## Decision

Each plugin is an ES6 class that extends `BasePlugin`.
A registry holds the classes.
The base class defines a lifecycle for turning a plugin on and off after construction.

## How it works (as built then)

- The first `BasePlugin` (February 2015) defined a getter `hot` for the instance.
- At tag 0.18.0 `_base.js` has `constructor`, `init`, `enablePlugin`, `disablePlugin`, `addHook`, `removeHooks`, `clearHooks`, `callOnPluginsReady`, `onAfterPluginsInitialized`, and `onUpdateSettings`.
- Each plugin implements `isEnabled()` by reading its settings. `updatePlugin` re-reads them when settings change.
- `registerPlugin` (0.20.0) stores the class in `Handsontable.plugins[Name]` and keeps instances in a WeakMap. It hooks `construct` and `afterDestroy`.

## Alternatives considered

- Not recorded in the history.

## Consequences

- Core plugins were rewritten one at a time through 2015.
- The `registerPlugin` change of October 2015 was reverted on 2016-01-27 (690893202d). That is outside this period; the next period's records should cover it.
- External packages can extend the base class. Inferred from the commit about moving skeleton classes to another repository.

## Open questions / not recorded

- Why the lifecycle was added in July 2015. Not recorded in the history.
