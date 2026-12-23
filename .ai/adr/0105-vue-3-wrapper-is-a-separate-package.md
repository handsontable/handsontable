# 0105. Vue 3 is supported by a separate wrapper package

- Status: Accepted (reconstructed from history)
- Date: 2021-12-06
- Evidence:
  - ddfd5bce76 "Issue 7545: Vue3 Wrapper (#8727)" (2021-12-06)
  - d9cdb4ff10 "Add documentation for Vue 3 wrapper (#8991)" (2021-12-14)
  - #8727, issue #7545
  - CHANGELOG 11.1.0

## Context

The existing Vue wrapper stopped working with Vue 3.0.0 (issue #7545). Vue 2 and Vue 3 differ in their component and rendering APIs.

## Decision

Publish a new package, `@handsontable/vue3`, in `wrappers/vue3`, next to the Vue 2 wrapper. The commit describes it as "in the form of a new NPM package".

## How it works (as built then)

- Its own build configuration produces CommonJS, ES module, UMD, and minified builds.
- It offers the same functionality as the Vue 2 wrapper, except declarative renderers and editors.
- It lives in the monorepo and shares the version number and the CI workflow.

## Alternatives considered

Not recorded in the history. Inferred from the layout: one package that supports both Vue versions was not built.

## Consequences

- Two Vue wrappers are released and maintained together.
- Docs for Vue 3 were added in December 2021, and the later multi-framework docs setup (2022-09) names Vue 3 among the planned frameworks.
- The missing declarative renderers and editors are a feature gap against the Vue 2 wrapper.

## Open questions / not recorded

- Why a separate package was chosen over one package with a compatibility layer. Not recorded in the history.
