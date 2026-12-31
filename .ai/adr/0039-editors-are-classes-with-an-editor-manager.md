# 0039. Make editors classes managed by an EditorManager and a registry

- Status: Accepted (reconstructed from history)
- Date: 2013-09-02
- Evidence:
  - 14e4cc1d61 "reimplement cell editing abstraction. Now TextEditor `<textarea>` is decoupled from cell selection and copy/paste keyboard handling; ..." (2013-02-25)
  - 463c330642 "new editor inheritance model; move inherit function to Handsontable.helper namespace; change `apply` to `call`" (2013-03-31; #516 "Inheritance improvement for editors")
  - 558b783027 "New architecture of editors. Now managing editors should be cleaner and creating new editor easier." (2013-09-02)
  - 82ea0a6f78 "If 'editor' property is a function (editor class) it is automatically registered, so that it can be a singleton." (2013-09-09)
  - 44174f4717 "First implementation of selectEditor" (2013-09-09)
  - aa43ebbff9 "Added getActiveEditor() method to public API" (2013-09-11)
  - 709e10f036 "Changed EditManager to EditorManager" (2013-09-11)
  - 8fbc578ecd "First draft of customEditor tutorial." (2013-09-09); 7d9af9247c "Full text of customEditor tutorial" (2013-09-11)
  - 6de506b386 "Changed editor API. val() has been split into getValue and setValue" (2013-11-25)
  - CHANGELOG 0.10.0-beta1: "new, cleaner editors API; all native editors are now public; added Select editor"

## Context

February and March work separated the text editor from selection handling and added an inheritance helper. Editors were still set up case by case in the core.

## Decision

Define editors as classes derived from `BaseEditor`. A manager in the core picks the editor for the active cell and drives it. Editors are registered by name and used as singletons per table instance.

## How it works (as built then)

- `src/editors.js` has `registerEditor` and `getEditor`. A function given as `editor` is registered on first use (82ea0a6f78).
- `src/editors/BaseEditor.js` defines the states VIRGIN, EDITING, WAITING and FINISHED and the methods `prepare`, `beginEditing`, `saveValue` and `extend`.
- `src/editManager.js`, renamed to EditorManager, owns the active editor. `getActiveEditor()` is public from 2013-09-11.
- The tutorial `customEditor.md` shows how to subclass. It labels the release "Handsontable 1.0.0", while the changelog says 0.10.0.

## Alternatives considered

Not recorded in the history.

## Consequences

- All built-in editors become public in 0.10.0-beta1.
- `val()` is split into `getValue` and `setValue` in November, a breaking change for custom editors.
- The WAITING state exists for asynchronous validation (see the validator record). Inferred from the order of commits.

## Open questions / not recorded

- Why the redesign came six months after the first abstraction. Not recorded in the history.
