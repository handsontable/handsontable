# 0108. Keyboard shortcuts are registered in a ShortcutManager with contexts

- Status: Accepted (reconstructed from history)
- Date: 2022-03-03
- Evidence:
  - c06c32ba1d "Add Shortcut Manager (#8955)" (2022-03-03)
  - 78a137fba4 "Split the Cmd and Ctrl mod keys from keyboard shortcuts (#9372)" (2022-04-05)
  - 264667953e "Remove non-spec keyboard shortcuts (#9429)" (2022-04-27)
  - #8955, issues #8942 and #8729
  - CHANGELOG 12.0.0 (breaking changes); migration guide 11.1 to 12.0, steps 3–4

## Context

Key handling was spread across plugins, editors, and the core as hard-coded `keyCode` checks in `beforeKeyDown` callbacks. Users could not remap a shortcut, and layouts that produce different key values caused bugs. Issues #8942 and #8729 describe the need.

## Decision

Add a ShortcutManager. Shortcuts are added to a context, and one context is active at a time. The built-in contexts are `grid`, `editor`, and `menu`. Built-in behaviors register through the same API, so users can add, remove, or remap them.

## How it works (as built then)

- The manager handles international keyboard layouts and iframes.
- The order of the `beforeKeyDown` and `afterDocumentKeyDown` hooks changed, and `afterDocumentKeyDown` now fires only for the listening instance. Both are breaking.
- Follow-ups split the Cmd and Ctrl modifiers (April 2022) and removed shortcuts that do not follow the platform specifications.
- Some handling stays outside the manager: CopyPaste, the AutocompleteEditor, fast edit in the EditorManager, and TextEditor resizing.

## Alternatives considered

Not recorded in the history.

## Consequences

- Many keyboard behaviors changed in 12.0.0, and the migration guide lists them.
- The accessibility work in 14.0.0 adds header, menu, and focus shortcuts to the same manager.
- Code that handles keys in `beforeKeyDown` still works but can conflict with registered shortcuts. Inferred from the order of hook calls.

## Open questions / not recorded

- Why the remaining exceptions were not moved into the manager. Not recorded in the history.
