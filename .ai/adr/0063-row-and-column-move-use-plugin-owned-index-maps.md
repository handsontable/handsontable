# 0063. Moving rows and columns is handled by plugins that own an index map

- Status: Accepted (reconstructed from history)
- Date: 2016-08-10
- Evidence: 41053a75fd "Rewrite manualColumnMove to ES6 #3281" (2016-03-03); c31f58058a "Rewrite ManualRowMove to ES6 #3281" (2016-03-04); 416907fbe7 "Change plugin manualRowMove and modifications in walkontable. #3626" (2016-08-10); e29e311952 "New behavior of the manualColumnMove plugin + fix in manualColumnFreeze. #3736" (2016-09-12); issues #3281, #3626, #3736; GitHub releases 0.24.0, 0.27.0, 0.28.0 (the changelog CHANGELOG.md points to)

## Context

- Through 0.23 the move state lived on the Handsontable instance as `manualColumnPositions` and `manualRowPositions`.
- Issue #3281 was a bug report: the wrong column was removed after a move.
- The two plugins were rewritten to ES6 classes in March 2016 (41053a75fd, c31f58058a).

## Decision

- The state of a move belongs to the plugin, not to the instance.
- 0.24.0 (2016-03-15) moves the arrays to `hot.getPlugin('manualColumnMove').columnPositions` and `hot.getPlugin('manualRowMove').rowPositions`. The release lists this as a breaking change (#3281).
- In 0.27.0 and 0.28.0 the plugins move groups of consecutive rows or columns and translate indexes through a mapper object.

## How it works (as built then)

- 416907fbe7 adds `rowsMapper.js` and `manualRowMoveUI.js` to the row plugin. e29e311952 adds `columnsMapper.js`, `ui/backlight.js`, and `ui/guideline.js` to the column plugin.
- The mapper converts between visual and physical positions. The plugins register it so that Core asks the plugin for the physical index.
- Walkontable `event.js`, `selection.js`, and `table.js` changed in 416907fbe7 to support the new header drag behavior.
- The checklists in #3626 and #3736 list: move consecutive groups, drag from anywhere in the header, show a snapping guideline, and a larger helper element.
- The `beforeRowMove`, `afterRowMove`, `beforeColumnMove`, and `afterColumnMove` hooks changed their arguments. The 0.27.0 and 0.28.0 notes mark this as breaking.
- With `manualColumnFreeze`, moves into, out of, or inside the frozen part are blocked.

## Alternatives considered

Not recorded in the history.

## Consequences

- Code that read `hot.manualColumnPositions` stopped working in 0.24.0.
- Moves are expressed in visual indexes while data stays at physical indexes. This relates to the record on visual indexes in the public API.
- A later period may have replaced these mappers. Not checked here.

## Open questions / not recorded

- Why the mapper approach was chosen over reordering the data array.
- Performance data for large tables.
- Scope note: the record is dated by the row plugin commit 416907fbe7, which first adds a mapper. The 0.24.0 move of the arrays (2016-03) is the earlier step.
- Row and column plugins were changed in two separate commits, five weeks apart.
