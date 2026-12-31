# 0112. Wrappers support only the framework versions their own teams support

- Status: Accepted (reconstructed from history)
- Date: 2023-06-12
- Evidence:
  - a81dd9ecc2 "Update the Angular wrapper to work with Angular@16. (#10396)" (2023-06-12)
  - 3f047619be "Move the `@angular/*` package to peer dependencies (#9575)" (2022-06-20)
  - 3e09192838 "Remove UNSAFE_ React methods using portals (#10263)" (2023-03-13)
  - da471ae312 "Add `angular-17` to the examples directory. (#10584)" (2023-11-15)
  - #10396, #9575, #10263
  - CHANGELOG 13.0.0 (breaking changes); migration guide 12.4 to 13.0

## Context

The wrappers targeted old framework versions, such as Angular 9 (2021). Supporting them blocked updates to the wrappers' own dependencies. Each drop of an old version had counted as a breaking change.

## Decision

State in 13.0.0 that Handsontable supports only versions of Angular, React, and Vue that their own teams support. Dropping an older framework version is no longer a breaking change.

## How it works (as built then)

- The Angular wrapper was updated to work with Angular 16. It builds on Angular 12 and is tested down to that version. Official support covers Angular 14–16.
- Examples for Angular 14–16 were added and those for older versions removed.
- `@angular/*` packages moved to peer dependencies in 2022 (#9575).
- UNSAFE_-prefixed React lifecycle methods used for portals were removed (#10263), which needs React 17 or later for that part.

## Alternatives considered

Not recorded in the history.

## Consequences

- A major release is no longer needed only to drop a framework version.
- Users of older Angular or React versions must stay on an older Handsontable release.
- Later work added Angular 17 examples. See da471ae312.

## Open questions / not recorded

- How the supported versions are checked on each release. Not recorded in the history.
