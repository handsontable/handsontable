# 0071. Cell types, validators, and editors are registered through Handsontable.cellTypes

- Status: Accepted (reconstructed from history)
- Date: 2017-05-23
- Evidence: 00e541a5b1 "Added ability to register new cell types. #4254" (2017-05-23); 6d74279b38 "0.32.0-beta2" (2017-05-23); 72ddbb946e "WIP. #4070" (2017-02-27); issue #4254; GitHub release 0.32.0 (the changelog CHANGELOG.md points to)

## Context

- The Babel migration (#4070) regrouped the globals. The cell types were kept in a private `_cellTypes` object inside the module.
- Issue #4254 reports that after 0.32.0-beta1 custom code such as `Handsontable.cellTypes.autocomplete2 = ...` no longer worked, because the lookup used the private object and not `Handsontable.cellTypes`.

## Decision

- Expose a public function `Handsontable.cellTypes.registerCellType(name, definition)`.
- It follows the pattern already used by `registerRenderer` and `registerEditor`. The maintainer comment on #4254 states this intent.
- Registering a cell type also registers its editor, renderer, and validator under aliases automatically.

## How it works (as built then)

- 00e541a5b1 deletes the single file `src/cellTypes.js` and adds a `src/cellTypes/` folder with one module per type (`autocompleteType.js`, `checkboxType.js`, `dateType.js`, `dropdownType.js`, `handsontableType.js`, `numericType.js`, `passwordType.js`, `textType.js`) and an `index.js`.
- `index.js` keeps the types in a `staticRegister('cellTypes')` store and registers the built-in types through the same `registerCellType` function that users call.
- `registerCellType(name, type)` reads the `editor`, `renderer`, and `validator` keys of the object. It registers each one under the same name with `registerEditor`, `registerRenderer`, and `registerValidator`, then stores the type.
- `index.js` also exports `getCellType`, `hasCellType`, `getRegisteredCellTypeNames`, and `getRegisteredCellTypes`.
- An unknown type name throws an error that points users to `Handsontable.cellTypes.registerCellType`.
- The 0.32.0 release notes show an example with `registerCellType` and list `registerValidator`.
- Inferred from the code: built-in and custom types share one store, so internal lookups and user registrations see the same data.

## Alternatives considered

- Leave direct assignment to `Handsontable.cellTypes.<name>` working by exposing `_cellTypes`. Not chosen. The comment on #4254 prefers a registration function, with no reason stated beyond consistency.

## Consequences

- Custom cell types written for 0.31 and earlier needed a change to call `registerCellType`.
- The `register*` functions are the documented way to add editors, renderers, validators, and cell types in 0.32.0.
- Later registry changes in other periods are not covered here.

## Open questions / not recorded

- Whether the old assignment style was kept as a deprecated path. Not checked.
- Whether the registry is global to the page or per instance. Not checked.
