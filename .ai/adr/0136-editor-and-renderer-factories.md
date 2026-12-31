# 0136. Add factory functions for defining editors and renderers

- Status: Accepted (reconstructed from history)
- Date: 2025-12-12
- Evidence:
  - ea84a05e95 "(JS/TS Only) Simple Cell Definitions (#11899)" (2025-12-12)
  - 256246309c "Reacts Feature/simple definition of custom cells react (#11978)" (2025-12-22)
  - #11899, #11978
  - CHANGELOG 17.0.0 (names a later form, `BaseEditor.factory`; not traced here)

## Context

Custom editors were classes with a lot of setup code. The PR is based on an external proof of concept and aims to reduce boilerplate.

## Decision

Add `editorFactory` and `rendererFactory` helpers that build an editor or renderer from a plain definition. Keep the old class API working.

## How it works (as built then)

- `src/editors/factory.js` holds the editor factory.
- It is exposed as `Handsontable.editors.editorFactory`. The renderer one is `Handsontable.renderers.rendererFactory`.
- The approach is functional and the PR says it is backward compatible.
- #11978 adds the equivalent for the React wrapper.

## Alternatives considered

Not recorded beyond the proof of concept the PR builds on.

## Consequences

- Existing class-based editors keep working.
- A later changelog entry shows the API got a new name in 17.0; that belongs to the next period.

## Open questions / not recorded

- Who wrote the proof of concept. Not named here.
- Whether the factory became the recommended way. Not recorded.
