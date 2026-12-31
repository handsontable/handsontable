# 0142. Load and mutate rows on a server through a DataProvider plugin that reports errors with the Notification plugin

- Status: Accepted (reconstructed from history)
- Date: 2026-03-31
- Evidence:
  - 0437dbaa68 "Add Server-Side Row Model dataProvider" (2026-03-31)
  - 8f4fb2f800 "Notification plugin" (2026-04-14)
  - 0247ea6f4c "Replace Dialog with Notification plugin in the DataProvider" (2026-04-16)
  - #12147, #12299, #12340
  - CHANGELOG 17.1.0: "Added the DataProvider plugin and `dataProvider` table option for server-side row loading and mutations."; "Added Notification plugin for non-blocking toast notifications."
  - CHANGELOG 18.0.0: "Changed the Notification plugin to render its toasts in the grid's overlay layer."

## Context

#12147 introduces a "Server-Side Row Model" in the plugin system and names Pagination, columnSorting, Filters, EmptyDataState and Dialog as the plugins it works with.

## Decision

Add a `DataProvider` plugin driven by a `dataProvider` option with callbacks, instead of binding data to a local array. Report failed fetches and failed mutations with a new Notification plugin (toasts), not with the Dialog plugin that the first version used.

## How it works (as built then)

- Option shape (types in `handsontable/types/plugins/dataProvider/dataProvider.d.ts`): `rowId`, `fetchRows(queryParameters, { signal })` returning `{ rows, totalRows }`, and `onRowsCreate`, `onRowsUpdate`, `onRowsRemove`. All keys are required; an incomplete object logs a warning and keeps the plugin off.
- Query parameters are `page`, `pageSize`, `sort` and `filters`. Sorting is single-column and uses the column `prop`. Filters use the shape of the Filters `exportConditions`.
- With a valid configuration, `trimRows`, `manualRowMove`, `manualColumnMove` and `multiColumnSorting` do not enable, and a warning is printed for each one still set.
- Hooks include `beforeDataProviderFetch` (with `skipLoading`), `afterDataProviderFetch`, `afterDataProviderFetchError` and `afterRowsMutationError`.
- Notification plugin (#12299): toasts with variants, auto-dismiss with pause on hover, i18n labels, theme tokens. F6 moves focus into the toast region; Escape and Shift+Tab return it to the grid. The scope uses `enableFocusCatchers: false`.
- #12340: errors use `notification: true`; a failed fetch shows a persistent toast with a Refetch action; duplicate toasts after a failed refetch were removed.

## Alternatives considered

- Dialog for errors was implemented first and replaced two weeks later. The reason is given only as alignment with the Notification API (#12340). Not recorded beyond that.

## Consequences

- Server-driven grids exclude row moves and trimmed rows by design.
- The plugin directory carries its own `AGENTS.md` describing the notification-vs-dialog contract (#12676).

## Open questions / not recorded

- Why multi-column sorting and column moves are excluded. Not recorded in the history.
