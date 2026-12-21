# 0017. Bind data by reference and accept object data sources

- Status: Accepted (reconstructed from history)
- Date: 2012-09-18
- Evidence:
  - 3ad7f54b3f "feature: (first breaking change ever). Now getData always returns grid data as copy. You can provide parameters to extract only a fragment of grid data. Also added new method getDataReference, that works as previous getData(true)." (2012-09-09)
  - 4a100d8932 "feature: allow for nested object data source (validates test case)" (2012-09-18)
  - eae6169893 "feature: make `columns` option working with arrays" (2012-09-21)
  - 2ede9fb00d "bugfix: dataSchema was not used with empty data source; fix that and update docs (issue #208)" (2012-10-26)
  - e79315df6c "new callback `onCreateRow`; `dataSchema` can now be a function that returns object/array" (2012-12-21)
  - Earlier base: e516e64555, 789a88d8f8, 17a5d140c9 (see the record on the data array as primary source)
  - CHANGELOG: 0.7.0 ("Adds binding to object data source", "Adds selective column rendering (using `columns` option)", "Now data is assigned to Handsontable as reference (prior versions had data copied)")

## Context

In May 2012 the data array became the primary store (see the record on the data array as primary source). That store was a two-dimensional array that the grid copied on load. The 0.7.0 CHANGELOG says "prior versions only allow 2-dimensional array data source" and "prior versions had data copied".

## Decision

Keep the user's own data object in the grid and read and write it in place. Accept an array of objects as well as an array of arrays. Let the `columns` option map grid columns to properties. Let `dataSchema` describe the shape of a new row.

## How it works (as built then)

- 4a100d8932 adds object rows, including nested objects. 17a5d140c9 had added the column-to-property mapping (`colToProp`, `propToCol`).
- `columns` selects and orders the columns to show. `eae6169893` makes it work with arrays as well.
- `dataSchema` gives the object or array used for a new row. At the end of 2012 it can be a function (e79315df6c, `core.js` calls `priv.settings.dataSchema()`). It is also used when the data source is empty (2ede9fb00d, issue #208).
- Row and column insertion and removal change `priv.settings.data` directly with `push`, `splice`, and `pop`.
- `getData` returns a copy. `getDataReference` returns the array that the grid edits (3ad7f54b3f). The 0.6.0 CHANGELOG describes the second as "faster but can mess up if manipulated outside the plugin".

## Alternatives considered

- Keep copying the data. This is what versions before 0.7.0 did. The history does not say why it was dropped. Inferred: copying a large array costs time and memory, and users could not see their own object change.
- Not recorded: any other binding approach.

## Consequences

- Edits made in the grid change the caller's array (inferred from the in-place `push`, `splice`, and `pop` calls). How the grid learns about edits made outside it is not recorded.
- Object data sources need a schema when the data is empty, so `dataSchema` became part of the configuration.
- The release is flagged in the CHANGELOG as having "partial incompability" with earlier ones (see the record on breaking changes).

## Open questions / not recorded

- Why binding by reference was chosen over a copy.
- How the grid should learn about outside changes. The history only shows the `render` method being documented in 0.8.0.
