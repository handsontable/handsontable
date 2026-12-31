# 0091. Warn in the console about deprecated and removed plugin hooks

- Status: Accepted (reconstructed from history)
- Date: 2020-01-13
- Evidence:
  - ecd85bbcd8 "Add deprecated warning messages mechanism for plugin hooks (#6613)" (2020-01-13)
  - 7f1ad833b1 "Add deprecation warning for the HeaderTooltips plugin (#7034)" (2020-06-23)
  - #6613; issues #6465, #7023, #7026
  - Release notes 8.0.0; `CHANGELOG.md` 8.0.0

## Context

Version 8.0.0 removed several hooks (`modifyRow`, `modifyCol`, `unmodifyRow`, `unmodifyCol`, and others, see the index mapper record). Applications that still registered them would fail without a message. Issue #6465 contains a task for this: add "a warning message for removed hooks", with the text `Plugin hook "modifyRow" was removed in Handsontable 8.0.0. Please consult release notes <link> to learn about the migration path`.

## Decision

Add a mechanism in `src/pluginHooks.js` that prints `console.warn` messages when someone uses a hook that is removed or deprecated. Use the same mechanism style for deprecated plugins and browsers announced in 8.0.0.

## How it works (as built then)

- Two collections in `pluginHooks.js`: removed hooks share one message template that points to the release notes; deprecated hooks each have an individual message.
- Warnings fire on `addHook`, on hooks passed in the constructor settings, and on `updateSettings` (stated in the pull request).
- The commit also fixes `toSingleLine` (template literal helper), which failed on strings without whitespace.
- Deprecated in 8.0.0 with the same style of warning: the `HeaderTooltips` plugin (#7023, #7034; "We will remove it in the next major version"), the `ObserveChanges` plugin, and IE support (#7026: "we will no longer try to fix or workaround IE bugs"). IE has no runtime warning; it is announced in release notes and the supported browsers page (the issue lists these items).

## Alternatives considered

Not recorded in the history.

## Consequences

- Breaking changes in hooks are discoverable at runtime, in addition to the release notes.
- `pluginHooks.js` holds the list of removed hooks and grows with each major release (inference).
- Removal of the deprecated items is left to a later major version; this period does not show it.

## Open questions / not recorded

- Whether a standard deprecation policy (how many versions a warning stays) was written down; the history shows only "next major release".
