# 0038. Move undo/redo and copy/paste out of the core into optional plugins

- Status: Accepted (reconstructed from history)
- Date: 2013-08-14
- Evidence:
  - dc2867b880 "New implementation of UndoRedo. ChangeAction, CreateRowAction and RemoveRowAction works" (2013-08-14)
  - 1d495ce08b "UndoRedo is now decoupled from Core and redesigned to be an optional plugin." (2013-08-26)
  - 322325dd5d "Moved copy and paste functionality to the separate plugin. Coping and pasting can now be disabled using copyPaste option." (2013-12-05)
  - CHANGELOG 0.9.16 and 0.10.0

## Context

Undo and redo lived in `src/undoRedo.js` and was called from the core. Copy and paste handling sat in the core as well. The plugin model (see the first record) existed but these two features did not use it.

## Decision

Make both features plugins. Undo/redo is rewritten around action objects. Copy/paste gets the option `copyPaste` to switch it off.

## How it works (as built then)

- `src/plugins/undoRedo.js` defines `Handsontable.UndoRedo` with `Action` classes: `ChangeAction`, `CreateRowAction`, `RemoveRowAction`. It listens to hooks through `addHook`.
- The core no longer references it, so a build without the file still works. Inferred from the commit title "decoupled from Core".
- `src/plugins/copyPaste.js` uses the `beforeKeyDown` hook and the SheetClip library to parse clipboard text.

## Alternatives considered

Not recorded in the history. The first undo/redo commit is a new implementation, so the old one was replaced rather than moved.

## Consequences

- The core shrinks, in line with the changelog's later claim about code size (see the record on replacing third-party UI).
- Undo/redo depends on hooks that report row and column changes. The observeChanges work of the same month added matching hooks. Inferred from the order of commits.
- A page that removes the plugin file loses these features without an error. Inferred.

## Open questions / not recorded

- Why undo/redo was rewritten rather than refactored. Not recorded in the history.
