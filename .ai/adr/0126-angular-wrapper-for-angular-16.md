# 0126. Ship a new Angular wrapper for Angular 16 and later next to the old one

- Status: Accepted (reconstructed from history)
- Date: 2025-06-02
- Evidence:
  - 12aa113870 "Modern angular 16+ wrapper. (#11511)" (2025-06-02)
  - 1f963e9fb0 "Correct the angular wrapper reference in the release script. (#11732)" (2025-07-10)
  - ecf905397f "Fix tree-shaking in angular-wrapper (#11738)" (2025-07-22)
  - 260afca554 "Update the README files with the deprecation info. (#11727)" (2025-07-11)
  - #11511, #11732, #11738, #11727
  - CHANGELOG 16.0.0

## Context

The `@handsontable/angular` package in `wrappers/angular` is the existing wrapper. The new package is a separate rewrite. The RFC issues the work refers to are private and were not read.

## Decision

Add `@handsontable/angular-wrapper` in `wrappers/angular-wrapper`. Keep the old package and mark it deprecated.

## How it works (as built then)

- The peer dependency is `@angular/core >=16.0.0`.
- The package uses standalone components and a `GridSettings` type for the configuration.
- The release script and tree-shaking needed fixes soon after (#11732, #11738).
- The READMEs of the old Angular and React wrappers carry a deprecation notice (#11727).

## Alternatives considered

Update the old package in place. Not recorded.

## Consequences

- Two Angular packages exist during the deprecation window.
- The new package needs Angular 16 or later. The old package's range is not recorded here.

## Open questions / not recorded

- The reasons stated in the RFC. Not readable.
- The removal date of the old package.
