# 0015. Accept breaking changes in 0.x releases, announce them in a changelog, and soften them with a legacy plugin

- Status: Accepted (reconstructed from history)
- Date: 2012-09-09
- Evidence:
  - 0b9a49071d "docs: add changelog" (2012-06-18)
  - 3ad7f54b3f "feature: (first breaking change ever). Now getData always returns grid data as copy. You can provide parameters to extract only a fragment of grid data. Also added new method getDataReference, that works as previous getData(true)." (2012-09-09)
  - f4d0a94381 "refactor: (breaking!) default value for a cell is null (used to be string)" (2012-10-16)
  - 174273d15f "modernize autocomplete syntax (now declared in `columns` or `cells` option); keep support for old api through legacy plugin" (2012-11-06)
  - fb55effd92 "breaking: rename startRows/Cols to minRows/Cols; give new meaning to startRows/Cols (described in README.md)" (2012-11-20)
  - 6cd0df45cd "breaking: show error when trying to use old setting 'rows' or 'cols'" (2012-11-20)
  - 083736774d "for backwards compatibility startRows/startCols is still legal when data is set, but it is treated as minRows/Cols" (2012-11-21)
  - 88bdaffe91 "public methods `setCellReadOnly`, `setCellEditable` are removed. Use `readOnly` cell property to make a cell read-only. See `demo/readonly.html` for examples" (2012-12-28)
  - 30814b5ea6 "bump version to 0.8.0-beta1" (2012-12-11; CHANGELOG.md file)
  - CHANGELOG: 0.6.0, 0.7.0 ("partial incompatibility"), 0.8.0-beta1 to beta4 ("Other changes")

## Context

The version stayed below 1.0 through 2012, and the API changed often. The first changelog was a section of the README (0b9a49071d, 2012-06-18). No rule on compatibility is written down in the history.

## Decision

Treat 0.x minor releases as allowed to break the API. Mark the break in the commit subject ("breaking", "(breaking!)") and list it in the changelog. When the cost to users is high, keep the old form working in a `legacy` plugin or with a fallback, and fail with an error where the old form cannot work.

Inferred from the order of commits: this is a practice that formed over the period. No commit states it as a rule.

## How it works (as built then)

- 3ad7f54b3f is called "first breaking change ever". `getData` returns a copy. `getDataReference` returns the live array.
- fb55effd92 renames `startRows` and `startCols` to `minRows` and `minCols`. 6cd0df45cd throws an error for the older names `rows` and `cols`. 083736774d keeps `startRows` and `startCols` working when `data` is set.
- 174273d15f moves old autocomplete options into `src/plugins/legacy.js`, which uses the `afterGetCellMeta` hook to translate them (see the record on plugin hooks).
- The 0.6.0 CHANGELOG entry lists "potential incompabilities": `getData` loses its `asReference` parameter, and scrolling needs `overflow` set on the container itself. The 0.7.0 entry lists "Features removed: Legend" with a pointer to cell renderers.
- 88bdaffe91 removes `setCellReadOnly` and `setCellEditable`. The `readOnly` cell property replaces them. `colCount` and `rowCount` are removed in the same release. The 0.8.0 changelog names the replacements, `countRows()` and `countCols()`.
- 30814b5ea6 moves the changelog to a `CHANGELOG.md` file.

## Alternatives considered

Not recorded in the history.

## Consequences

- Users upgrading between 0.x minors had to read the changelog. The 0.7.0 entry itself uses the phrase "partial incompatibility".
- The legacy plugin adds code that exists only for old option shapes.
- Later periods may replace this practice with a versioning policy. That is outside this record.

## Open questions / not recorded

- Whether users asked for a stable API. Not recorded in the history.
- When the legacy support was meant to end.
