# 0022. Optional features are plugins that attach to named hooks

- Status: Accepted (reconstructed from history)
- Date: 2013-01-08
- Evidence:
  - d6c6816c17 "feature: manual column resize (initial commit)" (2013-01-08)
  - c38c8bd00d "column sorting (initial commit)" (2013-01-14)
  - cbefc0eeae "feature: manual column move (initial release)" (2013-01-15)
  - be534c2fac "Added new hook - afterUpdateSettings fired after each updateSettings function." (2013-06-24)
  - ce350897d9 "AutoColumnSize plugin can now be enable/disabled using updateSettings method" (2013-08-02)
  - 6a7e7a5ef2 "ObsereChanges can now be enabled/disabled using updateSettings" (2013-08-05)
  - CHANGELOG 0.9.12: contextMenu, removeRow, observeChanges and autoColumnSize can be toggled through `updateSettings`

## Context

At the end of 2012 (950ed6b047) the core had `src/pluginHooks.js` with three hooks: `afterInit`, `afterGetCellMeta` and `walkontableConfig`. It offered `push`, `unshift` and `run`. The only plugin file was `contextMenu.js`, next to `legacy.js` and `extensions/removeRow`.

## Decision

Build each optional feature as a file in `src/plugins/` that registers functions on named hooks of `Handsontable.PluginHooks`. The core calls the hooks at fixed points. The Gruntfile lists the plugin files in build order.

## How it works (as built then)

- `src/plugins/manualColumnResize.js` calls `Handsontable.PluginHooks.push('afterGetColWidth', ...)` to change column widths.
- `src/plugins/columnSorting.js` uses `beforeGet` and `beforeSet` to translate visual rows into data rows.
- `src/plugins/manualColumnMove.js` uses `modifyCol` to translate column indexes.
- Plugins store their state on the instance, for example `instance.manualColumnPositions` and `instance.autoColumnWidths`.
- From June to August the team added `afterUpdateSettings`, so a plugin can switch on or off when settings change.

## Alternatives considered

Not recorded in the history. The commits do not discuss other ways to extend the core.

## Consequences

- The hook list grew with each feature. Later 2013 records describe the replacement of this hook registry (see the record on one hook system) and the move of undo/redo and copy/paste into plugins.
- Plugins share the instance object, so the history shows no isolation between them. Inferred from the code.
- The hook design is replaced after 2013. Not chased here.

## Open questions / not recorded

- Why hooks rather than events or subclassing. Not recorded in the history.
- Whether third parties were expected to write plugins in this period. Not recorded in the history.
