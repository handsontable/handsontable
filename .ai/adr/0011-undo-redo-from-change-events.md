# 0011. Undo and redo built on the change events

- Status: Accepted (reconstructed from history)
- Date: 2012-06-04
- Evidence:
  - 42248bfd2b "changes that allow for undo/redo" (2011-10-18)
  - 6efe82ff75 "maybe that last change was not needed  after all" (2011-10-22)
  - debb277e92 "feature: undo/redo" (2012-06-04)
  - 4f36b93164 "feature: allow undo/redo buttons in context menu (but not by default)" (2012-06-05)
  - e53aa21923 "refactor: separate undoRedo, blockedRows, blockedCols into separate files" (2012-07-09)
  - d81e25e6eb "refactor: move contextMenu to be a plugin; create public methods isUndoAvailable, isRedoAvailable, undo, redo" (2012-10-16)
  - CHANGELOG: 0.4.0 (undo/redo)

## Context

Every edit, paste, clear, and fill already went through one path that raised a change event with `[row, col, old, new]` tuples (see the record on change tuples and callbacks). Because the old value was part of each tuple, the history already held what undo needs.

In October 2011 the first attempt (42248bfd2b) changed internals "that allow for undo/redo". Four days later 6efe82ff75 states that the last change "was not needed after all". Why is not recorded in the history. No undo feature shipped in 2011.

## Decision

Build undo and redo as a separate module that listens to the public change event, instead of recording history inside each editing path.

## How it works (as built then)

- Inferred from the code at debb277e92 and e53aa21923: a `handsontable.UndoRedo` object subscribes to `datachange.handsontable`. For each change it appends the tuples to `data` and moves a revision counter `rev`.
- Changes whose origin is `undo` or `redo` are ignored, so replaying a change does not add a new history entry.
- Undo writes the old values back with `setDataAtCell`, swaps old and new in the tuples, and raises the change event with origin `undo`. Redo does the reverse with origin `redo`. Both then call `keepEmptyRows`.
- The `undo` option is on by default. The shortcuts are Ctrl+Z for undo and Ctrl+Y or Ctrl+Shift+Z for redo.
- 4f36b93164 adds undo and redo items to the context menu. They are off unless configured.
- After 2012-07-09 the code lives in `src/undoRedo.js`. After 2012-10-16 the instance exposes `isUndoAvailable`, `isRedoAvailable`, `undo`, and `redo`.

## Alternatives considered

- Recording history inside the editing code paths. Inferred from the order of commits: this is what 42248bfd2b started, and it was backed out four days later. The reason is not recorded.
- No other option is discussed in the history.

## Consequences

- Undo covers anything that raises a change event: typing, paste, delete, and fill.
- Structural operations such as row and column insertion or removal do not raise cell change events. Whether they are undoable in this period is not verified here.
- The module depends on the shape of the change tuple, so that shape became hard to change.

## Open questions / not recorded

- Why the 2011 attempt was dropped.
- Any limit on history size. Not recorded in the history.
