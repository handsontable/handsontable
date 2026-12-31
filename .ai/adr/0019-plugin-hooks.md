# 0019. Plugin hooks for extending the core

- Status: Accepted (reconstructed from history)
- Date: 2012-10-16
- Evidence:
  - 589c5d9ac4 "initial RemoveRow extension release" (2012-07-09)
  - d81e25e6eb "refactor: move contextMenu to be a plugin; create public methods isUndoAvailable, isRedoAvailable, undo, redo" (2012-10-16)
  - 41304ab7d1 "feature: allow full customisation of jQuery-contextMenu" (2012-10-17)
  - 174273d15f "modernize autocomplete syntax (now declared in `columns` or `cells` option); keep support for old api through legacy plugin" (2012-11-06)
  - 0b1e65b4cd "initial integration with walkontable" (2012-11-29)

## Context

From July 2012 optional features lived in `extensions/`. The RemoveRow extension (589c5d9ac4) was the first of them. The core held the context menu directly. There was no defined place for code outside the core to run inside the core's flow.

## Decision

Add a small hook registry, `Handsontable.PluginHooks`. Move the context menu and the old-option support into `src/plugins/` and have them register on hooks.

## How it works (as built then)

- `src/pluginHooks.js` holds a list of functions per hook name. The methods are `push`, `unshift`, and `run(instance, hook, args)`. `run` calls every function with the instance as `this`.
- Three hooks exist at the end of 2012: `afterInit` (run when an instance is set up), `afterGetCellMeta` (run after a cell's properties are built, with `row`, `col`, and the properties object), and `walkontableConfig` (run while the Walkontable options are built).
- The context menu plugin (d81e25e6eb, `src/plugins/contextMenu.js`) registers `createContextMenu` on `afterInit`. `src/tableView.js` runs `walkontableConfig` with the options object before it builds the table.
- The legacy plugin (`src/plugins/legacy.js`) registers on `afterGetCellMeta` and rewrites the old `autoComplete` rule list into cell type properties.
- The plugins are in the Grunt concat list, so they ship in the single file. Extensions in `extensions/` do not.

## Alternatives considered

- Extensions that attach from outside, as in 589c5d9ac4. They stay in `extensions/`. By the end of the period the RemoveRow extension also uses the registry: it pushes a function on `walkontableConfig`. No discussion of why a hook list was chosen is recorded.

## Consequences

- Behavior can be added or changed without editing `core.js`. The old autocomplete options could be kept alive without leaving code in the core.
- Hook names and argument lists became a public surface, but they are not documented in the CHANGELOG. Whether users were told is not recorded.
- Hooks run in registration order. There is no way to cancel or to remove a hook in this version.
- Later periods may replace this registry. That is outside this record.

## Open questions / not recorded

- Why only three hooks were defined.
- Whether third-party plugins used the registry in this period.
