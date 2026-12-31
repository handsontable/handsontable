# 0098. The core and the framework wrappers live in one monorepo with one version

- Status: Accepted (reconstructed from history)
- Date: 2021-02-18
- Evidence:
  - 8b600db139 "Monorepo Phase 2 (#7434)" (2021-02-18)
  - 2e85c60e34 "Add the same license to the warppers as the main repo (#7623)" (2021-03-11)
  - 4e8df3298b "Move handsontable to its own subdirectory. (#8851)" (2021-10-19)
  - #7434, issue #7380 "Introducing a monorepo.", #7425
  - CHANGELOG 8.3.2: entry on introducing the monorepo
  - CHANGELOG 11.0.0: "Moved the entire Handsontable package to ./handsontable" (#8759)

## Context

The Angular, React, and Vue wrappers lived in separate repositories. A change to the core that affected a wrapper needed coordinated pull requests and releases.
Issue #7380 proposes one repository. The commit title says "Phase 2", so an earlier phase existed. That phase is not found in this period's history.

## Decision

Move the wrappers into `wrappers/` (angular, react, vue) in the main repository. Manage packages with npm workspaces, share one version number across all packages, and keep one `CHANGELOG.md`.

## How it works (as built then)

- npm 7 is required for workspaces.
- Root scripts delegate commands to each package (`delegate-command`), bump versions, freeze a release, publish, verify bundles, and swap links between local packages.
- CodeSandbox CI configuration was added for pull requests.
- GitHub Actions used Node 15. The Angular wrapper moved to Angular 9.
- The wrappers received the same license text as the core (2e85c60e34).
- On 2021-10-19 the core itself moved from the repository root to `handsontable/`, so all packages sit at the same level. The `resources` directory moved to the root in a follow-up.

## Alternatives considered

Not recorded in the history. Inferred from the issue title: separate repositories were the alternative in use before.

## Consequences

- Wrappers, docs, examples, and visual tests (2023) share one pull request flow.
- A wrapper release always carries the core version, even with no wrapper change. Inferred from "one version".
- Later records in this period (framework support policy, Vue 3 wrapper, CI) rely on this layout.

## Open questions / not recorded

- What Phase 1 contained. Not recorded in the history of this period.
