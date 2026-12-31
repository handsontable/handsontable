# 0137. Format numbers, dates and times through the native Intl APIs, with new intl-date and intl-time cell types

- Status: Accepted (reconstructed from history)
- Date: 2026-01-30
- Evidence:
  - 118f537d1e "Add support for Intl.NumericFormat options" (2026-01-30)
  - 48acfa2d91 "Add support for Intl.DateTimeFormat options" (2026-02-12)
  - #11997 "Add support for Intl.NumericFormat options"
  - #11999 "Add support for Intl.DateTimeFormat options"
  - CHANGELOG 17.0.0: "Added support for `Intl.NumberFormat` options." and "Added support for `Intl.DateTimeFormat` options."
  - CHANGELOG 17.0.0, Deprecated: numbro.js, moment.js, Pikaday

## Context

Before this period the `numeric` cell type formatted values with numbro (`pattern` and `culture`), and the `date` and `time` cell types used moment.js format strings and the Pikaday date picker. All three were runtime dependencies of the `handsontable` package. The locale of a cell was set in different ways per type.

## Decision

Add the native `Intl.NumberFormat` and `Intl.DateTimeFormat` APIs as the way to describe formats. The `numericFormat` option accepts `Intl.NumberFormat` options, and two new cell types, `intl-date` and `intl-time`, accept `dateFormat` and `timeFormat` as `Intl.DateTimeFormat` option objects. The locale comes from the existing `locale` cell option. The numbro, moment.js and Pikaday paths stay in place and are marked deprecated, with a console warning for the numbro style. The PR text says the Intl variants are meant to become the default `date` and `time` types in the next major release.

## How it works (as built then)

- `numericFormat: { style: 'currency', currency: 'USD' }` with `locale: 'en-US'` replaces `{ pattern: '$0,0.00', culture: 'en-US' }`.
- `intl-date` and `intl-time` ship with their own editor, renderer, validator and value formatter. Source data for `intl-date` is ISO 8601 (`YYYY-MM-DD`). Source data for `intl-time` is 24-hour (`HH:mm`, `HH:mm:ss`, `HH:mm:ss.SSS`).
- Sorting and filtering support the new types.
- A new `valueFormatter` option transforms only the displayed value. The rendering pipeline in `tableView.js` now calls `baseRenderer` itself when a renderer did not, so renderers no longer have to call it (#11997).
- The deprecation entries in the 17.0.0 changelog point to a migration guide, "migration-from-16.2-to-17.0".

## Alternatives considered

- The PRs describe the change as backward compatible for one major version, so deprecation first and removal later was the chosen path. They do not describe other formatting libraries that were weighed. Not recorded in the history.

## Consequences

- Date and number formatting no longer need a third-party library, which made the later removal of numbro, moment.js and Pikaday possible (see the record on removing runtime dependencies).
- Two sets of date and time cell types exist side by side in 17.x.

## Open questions / not recorded

- Why native `Intl` was preferred over keeping the libraries. The PRs list the migration but give no reasoning in the text; the 18.0 removal PR (#12689) names bundle size and supply-chain risk.
- The measured size effect. Not recorded in the history.
