# 0024. Distribute a Web Component build alongside the jQuery plugin

- Status: Accepted (reconstructed from history)
- Date: 2013-02-19
- Evidence:
  - 79c09ce366 "Web Component experimental release" (2013-02-19)
  - 04c1d87500 "move web component distribution to dist_wc" (2013-04-26)
  - b88b446ac0 "update Toolkitchen Toolkit to Polymer (@3aec92c)" (2013-05-15)
  - 5b48c3cdeb "include all Web Component dependencies inside HTML Import" (2013-05-17)
  - d0a36d217a "observeChanges default on for Web Components" (2013-09-03)
  - deda775517 "rename Web Components' custom elements to <handsontable-table>, <handsontable-column>" (2013-10-28)
  - CHANGELOG 0.8.22, 0.9.0, 0.10.0-beta3 and 0.10.0-beta4

## Context

The core is a jQuery plugin. The first Web Component commit adds a wrapper that exposes the grid as a custom element.

## Decision

Keep a Web Component wrapper in `src/wc/` and build it into `dist_wc/` as an HTML Import that bundles its dependencies.

## How it works (as built then)

- `src/wc/handsontable-table.html` and a controller script define the element. Columns are declared with a child element, later named `<handsontable-column>`.
- A Grunt `replace:wc` task inlines the CSS and JS into `dist_wc/handsontable-table.html`.
- jQuery is bundled inside the component. The changelog says a future release will not depend on jQuery.
- The component turns on `observeChanges` by default (d0a36d217a), so changes to the bound array re-render the grid.
- The platform library changed name during the year: Toolkitchen Toolkit, then Polymer (b88b446ac0).

## Alternatives considered

Not recorded in the history.

## Consequences

- The element names changed in October, a breaking change for early users. Inferred from the rename commit.
- The platform library and element API moved several times in nine months.

## Open questions / not recorded

- Why the team started a Web Component build in February. Not recorded in the history.
- Whether the component was used outside the demos. Not recorded in the history.
