# 0029. Resolve global, column and cell settings through the prototype chain

- Status: Accepted (reconstructed from history)
- Date: 2013-04-09
- Evidence:
  - ec3ea4c467 "feature: prototypal settings" (2013-04-09)
  - e9fca2779f "feature: prototypal settings" (2013-04-10)
  - 091568f34d "feature: prototypal settings" (2013-04-11)
  - 7254193fad, d71dc3c9a7, b740f558f5 (follow-up commits with the same subject)
  - 16658f9426 "write constructor names with UpperCamelCase..." (2013-05-06; `DefaultSettings`, `GridSettings`)
  - ba56c7f8d0 "Handsontable 0.9.0-beta1" (2013-05-07)
  - c49ba332f9 "cache cellProperties in priv.cellSettings; run all validators at first render; ..." (2013-06-10)
  - CHANGELOG 0.9.0-beta1: "Cell properties now inherit from Column properties constructor, which inherit from Handsontable Constructor. This is based on JavaScript prototypal inheritance, rather than `$.extend` as previously"

## Context

Before April 2013 the settings for a cell were built by copying objects with `$.extend`, according to the changelog. The commits do not state the cause or cost that led to the change.

## Decision

Make three constructors that inherit from each other: global settings, then column settings, then cell properties. A lookup reads the value through the chain.

## How it works (as built then)

- At 091568f34d, `priv.settingsConstructor` holds the global settings. `priv.columnsConstructor[i]` is made by `Handsontable.helper.columnFactory(...)`.
- `getCellMeta` sets `cellConstructor.prototype = new priv.columnsConstructor[col]()` and then applies `cells(row, col, prop)` to the new object.
- A change to a global setting is visible to every column and cell that does not override it. Inferred from the prototype chain.
- 0.9.5 caches the cell properties in `priv.cellSettings` and binds `this` in `cells` to the cell properties.

## Alternatives considered

`$.extend` was the earlier approach, named in the changelog. No other option appears. Reason for the change: Not recorded in the history.

## Consequences

- Setting names must not collide across levels, because the chain returns the first match.
- 0.9.5 caches the cell properties, so a cached object must be dropped when settings change. Inferred from c49ba332f9; later fixes were not checked.
- Plugins read per-cell flags (for example `readOnly`, `type`) the same way.

## Open questions / not recorded

- Measured memory or speed effect. Not recorded in the history.
