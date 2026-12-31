# 0044. Store cell comments in cell meta and render them through a plugin

- Status: Accepted (reconstructed from history)
- Date: 2014-06-26
- Evidence:
  - 99f28de7bd, 01711715ca (first work, June 2014)
  - 8eb37eafa2 (first plugin file, 2014-07-21; refs #1467)
  - 30587b816b "render comment using afterRenderer plugin hook, not hardcoded in cellDecorator.js" (2014-07-23)
  - 3e56f47942 (2014-10-21; context menu entries `commentsAddEdit` and `commentsRemove`)
  - 205e0bb8b3 (2015-05-05; ES6 rewrite and modularization of the plugin)
  - Issue #1467 (proposal: edit comments from the context menu, show a corner indicator and a tooltip)
  - First contained in tag 0.11.0-beta2

## Context

Users asked for Excel-style cell comments (issue #1467).
The proposal named three parts: editing through the context menu, an indicator in the cell corner, and a tooltip on hover.

## Decision

Ship comments as a plugin.
Keep each comment in the cell's meta under the key `comment`.
Draw the indicator from the `afterRenderer` hook instead of inside the core cell decorator.

## How it works (as built then)

- Data access is `setCellMeta(row, col, 'comment', comment)` and `getCellMeta(row, col).comment`.
- The first version wrote the indicator inside `cellDecorator.js`. Commit 30587b816b moved that code into the plugin, which hooks into rendering through `afterRenderer`.
- Context menu items for adding, editing, and removing a comment were added in October 2014.
- In May 2015 the plugin was rewritten as ES6 modules (see the ES6 modules record).

## Alternatives considered

- Hard-coding the comment indicator in the core decorator. This was done first. Commit 30587b816b moved it into the plugin two days after the plugin file appeared. The subject says "not hardcoded".
- No other alternative is named.

## Consequences

- Comments are part of cell meta. They live in cell meta, which is separate from the data source.
- Other plugins can use the same `afterRenderer` approach to draw cell decoration.

## Open questions / not recorded

- Why meta and not a separate store. Not recorded in the history.
- Whether comments were meant to be saved by the host application. Not recorded in the history.
