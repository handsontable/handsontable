# 0033. Refer to renderers, editors and validators by string alias

- Status: Accepted (reconstructed from history)
- Date: 2013-05-18
- Evidence:
  - 2ba1afd0ec "feature: cell renderer and editor may now be declared as strings provided they are aliased in the lookup map" (2013-05-18)
  - 640eb3bac1 "getCellRenderer, getCellEditor, getCellValidator" (2013-11-15)
  - 467036de82 "remove legacy syntax for setting renderers, editors, validators: `{type: {renderer: ... }}`, now only flat syntax is valid: `{renderer: ... }`" (2013-11-15)
  - c8d3e4593d "Moved all renderers to common namespace Handsontable.renderers. Removed cellLookup.renderers object and replaced it with Handsontable.renderers" (2013-11-22)
  - 856551f014 "restore support for legacy renderer and editor namespace (e.g. `Handsontable.TextCell.renderer`)" (2013-12-13)
  - CHANGELOG 0.9.0, 0.10.0-beta4 ("value of `type` option can only be a string"), 0.10.0 (renderers namespace)

## Context

Before this commit a renderer or editor was set by passing a function. Inferred from the title of 2ba1afd0ec, which says strings are now allowed. The earlier cell types are in `src/cellTypes.js`.

## Decision

Let settings name a renderer, editor or validator with a string. A lookup map turns the string into the function.

## How it works (as built then)

- First version: `Handsontable.cellLookup = {renderer: {...}, editor: {...}}` in `src/cellTypes.js`, with `Handsontable.helper.getCellMethod`. It throws if the string is not in the map.
- November: `getCellRenderer`, `getCellEditor` and `getCellValidator` resolve strings or functions. The nested `{type: {renderer: ...}}` form is removed. `type` accepts a string only.
- Renderers move to `Handsontable.renderers` with `registerRenderer` and `getRenderer` in `src/renderers.js`. Editors follow the same pattern (see the editor record).
- 856551f014 puts the old paths such as `Handsontable.TextCell.renderer` back.

## Alternatives considered

Not recorded in the history.

## Consequences

- Custom types can be added by registering a name.
- Removing the nested syntax in November is breaking. The 2013-12-13 commit restores only the namespace paths, not the nested syntax. Inferred from the two subjects.

## Open questions / not recorded

- Why the restore was needed. Not recorded in the history.
- Do not cite issue #667 for the alias change. It is listed in the 0.9.0 changelog but has an unrelated title.
