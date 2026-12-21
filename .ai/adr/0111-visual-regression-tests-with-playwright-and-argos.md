# 0111. Visual regression tests compare screenshots on every pull request

- Status: Accepted (reconstructed from history)
- Date: 2023-02-02
- Evidence:
  - a442088080 "Add visual testing subpackage to the repo (#10165)" (2023-02-02)
  - c88655105d "Upgrade argos-ci to the latest version (#10591)" (2023-11-30)
  - #10165, #10591

## Context

The end-to-end tests check DOM and behavior, not appearance. Issue #8760 (RTL) already noted that the DOM does not change in RTL, so a visual check was needed.
The pull request says the setup was "tested in external fork" first, so it was a proof of concept when merged.

## Decision

Add a `visual-tests/` package. It takes screenshots with Playwright in Docker and compares them with Argos CI against the `develop` branch.

## How it works (as built then)

- The workflow runs after the Tests workflow.
- Argos differences block merging until a reviewer accepts them.
- Example pages for the checks live under `examples/next/visual-tests/` (with an Angular variant and others).
- Follow-ups adjusted the package exclusions of the publish step and upgraded Argos (November 2023).

## Alternatives considered

Not recorded in the history.

## Consequences

- Style and layout changes show up as reviewable differences.
- Docker is used so screenshots do not depend on a local operating system. Inferred from the setup.
- The accessibility work (14.0.0) changed visuals of invalid cells and relied on this check. Inferred from the order of commits.

## Open questions / not recorded

- Why Argos was chosen over other services. Not recorded in the history.
