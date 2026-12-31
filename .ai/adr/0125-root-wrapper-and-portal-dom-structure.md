# 0125. Wrap the grid in a root wrapper and render popups into a portal

- Status: Accepted (reconstructed from history)
- Date: 2025-05-09
- Evidence:
  - 64ee3e8445 "Fix accessibility issues and introduce new DOM structure with wrapper and portal (#11579)" (2025-05-09)
  - 86959f1f0e "Add migration guide from 15.3 to 16.0 to the documentation (#11654)" (2025-06-11)
  - #11579, #11654
  - CHANGELOG 16.0.0 (listed as breaking)

## Context

The PR title ties this change to accessibility fixes. Before it, the focus catchers sat inside the `treegrid` element. Where menus and dropdowns were attached before the change is not recorded.

## Decision

Turn the user's container into a root wrapper. Move the focus catchers outside the `treegrid`. Add a portal element for absolutely positioned UI.

## How it works (as built then)

- `.ht-root-wrapper` contains the focus catchers, the `.ht-wrapper.handsontable` element, and the license bar.
- The focus catcher is outside `treegrid`, for accessibility.
- `.ht-portal` carries the `ht-theme` class and holds menus, dropdowns, and similar elements.
- `StylesHandler` moves from Walkontable to core.
- The 15.3 to 16.0 migration guide (#11654) documents the change.

## Alternatives considered

The PR lists open items under "Next steps": confirm whether the change is breaking, and maybe change the default role from `treegrid` to `grid`. The changelog later labels it breaking. The role question has no recorded answer.

## Consequences

- Code or CSS that depends on the old DOM nesting can break. The changelog marks it so.
- Theme classes now apply to the portal too, so popups follow the theme. Inferred from the `ht-theme` class on the portal.

## Open questions / not recorded

- Whether the `treegrid` to `grid` change happened. Not checked.
- Which selectors users had to change. See the migration guide; not read in full.
