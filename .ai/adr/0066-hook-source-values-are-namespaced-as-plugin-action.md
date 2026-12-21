# 0066. The source argument of data hooks is namespaced as Plugin.action

- Status: Accepted (reconstructed from history)
- Date: 2017-01-27
- Evidence: e25da457ea "Add missing sources to hooks. #4017" (2017-01-27); issue #4017; GitHub release 0.31.0 (the changelog CHANGELOG.md points to)

## Context

- Data hooks such as `beforeChange` and `afterChange` receive a `source` string that tells what caused the change.
- Issue #4017 reports that some changes made by plugins reached the hooks with an undefined `source`.
- The sources that existed were plain words such as `autofill`, `paste`, and `undo`.

## Decision

- Every change that comes from a plugin carries a `source` of the form `Plugin.action`. Core operations keep their plain names.
- Missing sources are added in the same change.

## How it works (as built then)

- A comment on #4017 lists the renames: `autofill` becomes `Autofill.fill`, `external` becomes `ObserveChanges.change`, `paste` becomes `CopyPaste.paste`, `undo` becomes `UndoRedo.undo`, and `redo` becomes `UndoRedo.redo`.
- New sources for the context menu items: `ContextMenu.rowAbove`, `ContextMenu.rowBelow`, `ContextMenu.columnLeft`, `ContextMenu.columnRight`, `ContextMenu.removeRow`, `ContextMenu.removeColumn`, and `ContextMenu.clearColumns`.
- Unchanged names: `edit`, `loadData`, `populateFromArray`, `spliceRow`, `spliceCol`, and the other core sources.
- e25da457ea touches `core.js`, `pluginHooks.js`, the autofill, context menu predefined items, copy and paste, observe changes, and undo and redo plugins. It adds specs for `spliceRow` and `spliceCol`.
- The `pluginHooks.js` documentation of the hooks replaces a fixed list of sources with a link to a list in the tutorial on callbacks.
- 0.31.0 lists it as breaking: "Changed the possible values of the `source` property provided by plugin hooks (#4017)".

## Alternatives considered

Not recorded in the history.

## Consequences

- Applications that tested `source === 'paste'` or `'autofill'` had to change.
- The namespace shows which plugin produced a change, and new plugins have a naming rule to follow.
- Later additions of sources by other plugins are not covered here.

## Open questions / not recorded

- Why the `Plugin.action` format was chosen over a separate plugin field.
- Why core sources were not namespaced as well.
