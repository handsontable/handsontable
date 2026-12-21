# 0059. Keep nested headers, hidden columns, collapsible columns, and column summary out of the public repository

- Status: Accepted (reconstructed from history)
- Date: 2015-08-17
- Evidence:
  - 337615ac17 "remove the new plugins" (2015-08-17; removes `collapsibleColumns`, `hiddenColumns`, `nestedHeaders`, about 1300 lines)
  - 985fdccc0b "remove plugin and bottom overlay" (removes `columnSummary`, `overlay/bottom.js`, `bottomLeftCorner.js`, `FixedRowsBottomSpec`)
  - Earlier adds: fe2475b886 (`columnSummary`, 2015-06-22), fef14b02e3 (`nestedHeaders`, 2015-07-07), 75dcc229a2 (bottom-left corner, 2015-06-12), ff15134eb2
  - 2f37968635 and ad32e08147 (merges of `collapsible-headers-merged` and `fixed-rows-bottom-merged`, 2015-09-24; core changes only)
  - ca7bb3f059 "changes needed for the pro plugins" (2015-09-23)
  - 6a98548430, ae36a5b3b2, b8c3f96831, ae9304f593, c74b789d9d, f7a15d5b0f (core changes for filters, trim rows, and other plugins)
  - cf1fdb6f90 (2015-03-06; README and LICENSE; copyright to a company), 7288b76879 (merge)
  - First contained in tag 0.19.0

## Context

From June to July 2015 the `develop` branch gained several new features: column summary, nested headers, show and hide columns, and fixed rows at the bottom.
On 17 August they were removed from the public tree.

## Decision

Remove those plugins and the bottom overlay from this repository.
Keep core hooks and settings that the removed code needed.

## How it works (as built then)

- The September merges bring back only core pieces: `core.js`, hooks, `copyPaste`, and specs for `getCellsMeta` and `getCopyableData`.
- Commits such as "changes needed for the pro plugins" add extension points for code that lives elsewhere: `BindRowsWithHeaders`, an array mapper mixin, `trimRows`, and a filters setup.
- At tag 0.20.2 the plugin list has no `nestedHeaders`, `hiddenColumns`, `columnSummary`, or `filters`. The README does not mention a second edition. `LICENSE` is still MIT.

## Alternatives considered

- Not recorded in the history.

## Consequences

- The commit subject "pro plugins" is the only place the history names a second product. It does not define one.
- Later the project merged fixedRowsBottom into the community edition (6e2700e2f2, 2018-10-02). That belongs to a later period.

## Open questions / not recorded

- The reason for removal. Not recorded in the history. Inferred from the order of commits: removal on 17 August came before the "pro plugins" extension points of 23 September.
- Licensing terms for the removed code. Not recorded.
