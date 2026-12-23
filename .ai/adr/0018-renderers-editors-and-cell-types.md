# 0018. Renderers, editors, and cell types

- Status: Accepted (reconstructed from history)
- Date: 2012-10-02
- Evidence:
  - e84258b677 "feature: renderers initial release, renderers configuration option" (2012-10-02)
  - 15e1bd6d4e "feature: editors initial release" (2012-10-02)
  - 1b23c20a3a "feature: add AutocompleteRenderer, that adds down arrow to fields with autocomplete" (2012-10-08)
  - d60831869a "refactor: remove allowHtml parameter; examples how to use custom renderers instead" (2012-10-09)
  - 07f5d7a8da "refactor: now cell types have 2 methods `renderer` and `editor`" (2012-10-15)
  - 174273d15f "modernize autocomplete syntax (now declared in `columns` or `cells` option); keep support for old api through legacy plugin" (2012-11-06)
  - CHANGELOG: 0.7.0 ("Adds custom cell types (currently text, autocomplete or checkbox)", "Features removed: Legend")

## Context

Cell appearance was set by Legend rules (see the record on legend rules, which this one replaces). Editing was a text field, with autocomplete switched on by a list of rules. Showing HTML in a cell needed an `allowHtml` argument on the data methods (0.4.1).

## Decision

Split what a cell shows and how it is edited into two functions, a renderer and an editor. Bundle a renderer and an editor as a cell type. Choose the type per column or per cell.

## How it works (as built then)

- A renderer writes the content and style of a cell element. Three come with the library: text, autocomplete, and checkbox.
- An editor handles input for a cell. The same three exist.
- `src/cellTypes.js` pairs them as `Handsontable.TextCell`, `Handsontable.AutocompleteCell`, and `Handsontable.CheckboxCell`, each an object with `renderer` and `editor`.
- A cell type is chosen in the `columns` option or in a `cells` function, which receive per-cell properties. A custom renderer or editor can be given in the same place.
- In `src/core.js` the old rule list for autocomplete still works. 174273d15f routes it through the legacy plugin, which fills in the new cell type properties.
- d60831869a removes `allowHtml`. A custom renderer writes HTML where it is needed.

## Alternatives considered

- Keep adding options to Legend. The history shows Legend being used until 2012-09 and removed in 0.7.0. The CHANGELOG points users at "cell renderers" instead. No discussion of other options is recorded.

## Consequences

- Behavior that was spread over options (autocomplete lists, read-only, HTML) can be written as functions.
- The Legend feature is removed in 0.7.0, a breaking change.
- Later records use these functions: the Walkontable integration calls the cell type's renderer for every drawn cell (ff696ecf3e "use cell renderers with Walkontable", 2012-12-03).
- The set of built-in types is closed at three. Adding more is left to users in this period.

## Open questions / not recorded

- Why renderer and editor were kept as separate functions instead of one component.
- Whether users asked for custom editors. Not recorded in the history.
