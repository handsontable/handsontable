# 0040. Replace third-party UI dependencies with Handsontable itself

- Status: Accepted (reconstructed from history)
- Date: 2013-09-17
- Evidence:
  - 3763d923f4 "New autocomplete editor, which uses HansontableEditor" (2013-09-17)
  - 949cc5e3e2 "remove Bootstrap Typeahead (autocomplete cell type no longer uses it)" (2013-09-19)
  - 5b3f041476 "First version of context menu based solely on Handsontable. No custom menu items yet." (2013-10-03)
  - d15984f244 "Completely removed old contextMenu" (2013-10-07)
  - 637ac3b258 "remove remainings of jQuery context menu plugin" (2013-10-29)
  - 4f09f7b135 "remove remainings of jquery.contextMenu.js from Gruntfile and SpecRunner" (2013-10-30)
  - cbdc195c6b "Handsontable v0.10.0-beta2", c601a05cab "Handsontable 0.10.0-beta3"
  - CHANGELOG 0.10.0-beta2 and beta3 ("codebase reduced by more than 10%, compared to 0.9.x branch")

## Context

Two features borrowed widgets. The autocomplete editor used Bootstrap Typeahead (`lib/bootstrap-typeahead.js`). The context menu used the jQuery contextMenu plugin (`src/plugins/oldContextMenu.js` and `jquery.contextMenu.js`). The Handsontable-in-Handsontable editor had existed since March (see that record).

## Decision

Build the autocomplete dropdown and the context menu on Handsontable itself, and delete the two external widgets.

## How it works (as built then)

- The new autocomplete editor extends the nested-grid editor and shows the choices in an inner Handsontable.
- `src/plugins/contextMenu.js` (373 lines) renders the menu as a Handsontable with menu items as rows. The first version has no custom items.
- `lib/bootstrap-typeahead.js` and `src/plugins/oldContextMenu.js` are deleted. The Gruntfile and SpecRunner references go on 2013-10-30.

## Alternatives considered

Not recorded in the history.

## Consequences

- Fewer external styles and scripts to load. Inferred from the deleted files.
- The changelog gives a codebase reduction of more than 10 percent against the 0.9.x branch for beta2 and beta3.
- The autocomplete editor was rewritten, and its older tests were disabled during the switch (2a86f60be4 mentions this).
- Context menu keyboard navigation and custom items came later. Not chased here.

## Open questions / not recorded

- The motive: the history states results (size) but no reason for starting. Not recorded in the history.
