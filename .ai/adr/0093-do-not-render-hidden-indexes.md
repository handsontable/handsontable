# 0093. Do not render hidden rows and columns, with renderable indexes in the index mapper

- Status: Accepted (reconstructed from history)
- Date: 2020-05-06
- Evidence:
  - 929b22cff7 "Refactor HiddenColumns and CollapsibleColumns to be compatible with upcoming IndexMappers (#6547)" (2020-05-06)
  - b267f6c428 "New architecture for record translator (#5945)" (2019-11-08; the base this extends)
  - #6547 (includes the NestedHeaders rewrite from #6716)
  - Issue #6465 tasks: "indexMappers without hiddenIndexes" (#5751), "Extend indexMapper with hiddenCollection" (#6178), "Remove the connection between collapsibleColumns and hiddenColumns plugins" (#6204)
  - `CHANGELOG.md` 8.0.0

## Context

In 7.x a hidden column was drawn with a width of 0.1 px and a `firstVisibleColumn` class was set on the first visible column (the commit removes both). From that, hidden indexes were apparently still part of the rendered table (inference). The first index mapper (see its record) added a single kind of "skip" map. Issue #6465 lists the next steps: an index mapper that knows which indexes are hidden, and the hidden-column plugins moved onto it.

## Decision

Separate the two reasons an index may not appear. A trimmed index is excluded from the data view; a hidden index stays in the data view but is not rendered. Walkontable receives only renderable (visible) indexes and draws no DOM for hidden ones.

## How it works (as built then)

- Maps in `src/translations/maps/`: `TrimmingMap` (the renamed `SkipMap`) and `HidingMap`. `VisualIndexToPhysicalIndexMap` is renamed `IndexesSequence`. `aggregatedCollection.js` combines several maps of one kind.
- `IndexMapper` computes "renderable" indexes from the sequence and the hiding and trimming maps. `TableView`, `renderer/columnHeaders.js`, and the viewport calculators work on renderable indexes.
- `getColWidth` returns 0 for hidden indexes (earlier 0.1). The `firstVisibleColumn` CSS class and the `hiddenRow` and `hiddenColumn` hooks are removed.
- `HiddenColumns`, `HiddenRows`, and `CollapsibleColumns` use `HidingMap` and no longer depend on each other.
- `NestedHeaders` is rewritten in the same commit (#6716) and accepts only tree-like header structures. A `src/utils/dataStructures/tree.js` is part of that work.

## Alternatives considered

Not recorded in the history.

## Consequences

- Hidden indexes cost nothing in the DOM, and plugin dependency chains are removed (`collapsibleColumns` no longer needs `hiddenColumns`).
- Nested headers with non-tree structures (for example overlapping spans that were possible before) no longer work. This is a breaking change in 8.0.0.
- The squash of two large changes into one commit makes this commit hard to review by itself.

## Open questions / not recorded

- The measured rendering gains, if any.
- Why NestedHeaders was merged into this commit instead of its own pull request.
