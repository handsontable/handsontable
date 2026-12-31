# 0122. Ship a new React wrapper package built on functional components next to the old one

- Status: Accepted (reconstructed from history)
- Date: 2024-10-30
- Evidence:
  - f07af66748 "Add the `react-wrapper` package to the monorepo. (#11212)" (2024-10-30)
  - 08b4877eb2 "Correct the build artifact name for react-wrapper. (#11241)" (2024-10-30)
  - 260afca554 "Update the README files with the deprecation info. (#11727)" (2025-07-11)
  - #11212, #11241, #11727
  - #10831 (closed, not merged; it references an RFC, #10767, that this review could not open)
  - CHANGELOG 15.0.0

## Context

The existing `@handsontable/react` package in `wrappers/react` was built on class components. An earlier attempt, #10831, was closed without merging. The RFC it names is not readable from public sources.

## Decision

Add a new package, `@handsontable/react-wrapper`, in `wrappers/react-wrapper`. Keep the old `wrappers/react` package in place.

## How it works (as built then)

- The new package has its own source tree: `hotTable`, `hotTableInner`, `hotColumn`, `hotEditor`, and `renderersPortalManager`, among other files.
- Renderers and editors written as React components render through a portal manager. Inferred from the file names; the code was not traced.
- Both packages sit in the monorepo, so the old one keeps building and publishing.
- In #11727 (2025-07-11), the READMEs of `@handsontable/react` and `@handsontable/angular` carry a deprecation notice.

## Alternatives considered

Rewrite the old package in place. Not recorded as discussed; the old package stayed, which shows the choice.

## Consequences

- Two React packages exist during the deprecation window, with separate builds and release steps.
- The old package is deprecated about eight months after the new one lands.
- The build artifact name needed a follow-up fix the same day (#11241).

## Open questions / not recorded

- The reasons the RFC gave for the new design. The RFC is not readable.
- The removal date of the old package. Not recorded in the material read.
