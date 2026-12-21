# 0074. The numericFormat setting replaces format and language for number cells

- Status: Accepted (reconstructed from history)
- Date: 2017-09-05
- Evidence: 04cfc939ec "Reorganized Handsontable settings properties: renamed from `format` to `numericFormat`, removed `language`, moved keys for numbro to `numericFormat` object #4497" (2017-09-05); issue #4497; issue #4457; GitHub release 0.35.0 (the changelog CHANGELOG.md points to)

## Context

- Numeric cells used two top-level settings, `format` and `language`, which were passed to Numbro (see the record on Numbro).
- The name `language` was needed for the UI language (#4457, see the i18n record).
- The commit is dated 2017-09-05. A comment on #4497 says the work was merged into `develop` on 2017-10-25, so the date of the commit and the date of the merge differ.

## Decision

- One setting, `numericFormat`, holds an object with `pattern` and `culture`. The old `format` is renamed and `language` is removed from numeric settings.
- Example from the issue and the code documentation: `numericFormat: {pattern: '0,0.00 $', culture: 'de-DE'}`.

## How it works (as built then)

- 04cfc939ec changes `core.js`, `defaultSettings.js`, `numericEditor.js`, and `numericRenderer.js`.
- `core.js` and `numericRenderer.js` read `numericFormat.pattern` and `numericFormat.culture` where they read `format` and `language` before.
- `pattern` is passed to Numbro for number formatting. `culture` is used for currencies and languages. The documentation in `defaultSettings.js` links to the Numbro pattern and language lists.
- The default is `void 0`. The documented type changes from String to Object.
- The issue has a checklist for after deployment: docs, examples, TypeScript definitions, tutorials, and README.
- 0.35.0 (2017-12-06) lists the rename as a breaking change.

## Alternatives considered

Not recorded in the history. The issue gives the new shape and the link to #4457, and does not discuss options.

## Consequences

- Code that set `format` or `language` on numeric cells stopped formatting as before and had to switch to `numericFormat`.
- `language` can now mean the UI language only.
- The diff of `core.js` and `numericRenderer.js` shows no fallback to the old names.

## Open questions / not recorded

- Whether a deprecation warning was considered.
- Why `culture` was used as the key name and not `language`.
