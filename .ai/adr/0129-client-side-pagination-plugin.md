# 0129. Add client-side row pagination as a plugin that leaves core data getters alone

- Status: Accepted (reconstructed from history)
- Date: 2025-07-29
- Evidence:
  - 67073cb5e3 "Row pagination functionality (#11612)" (2025-07-29)
  - 3b34a44683 "Add entry to known limitation for pagination (#11818)" (2025-09-04)
  - 097c5fc68e "Add loading with pagination docs example (#11816)" (2025-09-24)
  - #11612, #11818, #11816
  - CHANGELOG 16.1.0

## Context

Handsontable had no built-in way to show rows page by page. The plugin was added in 16.1.

## Decision

Add a `Pagination` plugin that splits the rows already loaded in the grid into pages. It does not fetch pages from a server. It does not change the core data getters unless the caller uses its own methods.

## How it works (as built then)

- Source is `src/plugins/pagination/pagination.js` and `ui.js`.
- Options: `pageSize`, `pageSizeList`, `initialPage`, `showPageSize`, `showCounter`, `showNavigation`, and `uiContainer`.
- The plugin has 19 methods. Core getters keep returning all data. Callers use `getCurrentPageData` and `getPaginationData` for page-level data.
- Translation keys are added for all languages.
- Known limitations were added to the docs afterwards (#11818).

## Alternatives considered

Server-side pagination is out of scope. The history does not discuss it.

## Consequences

- Code that reads data through core getters sees all rows, not the current page. Callers must choose the plugin methods for page data.
- A page-aware override of the core getters was not made default.

## Open questions / not recorded

- Whether an option to override the getters was planned. Not recorded.
- The list of known limitations is in the docs; not copied here.
