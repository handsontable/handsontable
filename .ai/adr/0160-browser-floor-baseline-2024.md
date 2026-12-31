# 0160. The browser floor is the Baseline 2024 set, with an ES2024 target

- Status: Accepted (reconstructed from history)
- Date: 2026-08-26
- Evidence:
  - 14e6634566 "DEV-2148: Pin the ES API floor in tsconfig and fix the ES-floor docs (#13176)" (2026-08-14)
  - adacccb3d8 "DEV-2602: Raise the browser floor to the Baseline 2024 set (#13232)" (2026-08-26)
  - 0d7e16efd5 "DEV-3725: Document the 19.0 minimum browser versions (#14180)" (2026-11-05)
  - PRs #13176, #13232, #14180

## Context

The ES API floor was pinned in `tsconfig` first (#13176), which also corrected the ES-floor docs. The supported browser list was older than what the stylesheets and the code could use.

## Decision

Handsontable supports browsers in the Baseline 2024 set: Chrome and Edge 130 or later, Firefox 132 or later, Safari and iOS 18.2 or later. The compile target is `ES_TARGET` es2024. The change is breaking and ships in 19.0.

## How it works (as built then)

- `browser-targets.js` holds the floor. The build reads it.
- With the new floor the CSS output keeps `light-dark()`: 428 declarations contain it, against none before the change (pull request figures).
- The 19.0 migration guide lists the minimum versions (#14180).

## Alternatives considered

Not recorded in the history beyond the previous, lower floor.

## Consequences

- Users on older browsers must stay on 18.x.
- Later records rely on it: the theme options and the shared UI layer use newer CSS.

## Open questions / not recorded

- Usage data behind the choice of Baseline 2024 is not recorded.
