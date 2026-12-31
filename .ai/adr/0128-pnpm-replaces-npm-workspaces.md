# 0128. Replace npm workspaces with pnpm in the monorepo

- Status: Accepted (reconstructed from history)
- Date: 2025-07-01
- Evidence:
  - e592e79fd5 "Introduce pnpm (#11693)" (2025-07-01)
  - 2f3e087360 "Add the missing `http-server` dependencies to the examples + correct the `verify-bundles` script. (#11704)" (2025-07-02)
  - 479c0d0dbc and 98c6ac734b "Extend the 16.0 migration guide with the information about the switch to pnpm. (#11716)" (2025-07-07)
  - 7aea300858 "Regenerate the pnpm-lock file." (2025-07-09)
  - #11693, #11704, #11716

## Context

The PR for #11693 gives one reason: "constant problems with dependency management with npm workspaces".

## Decision

Switch the monorepo package manager from npm workspaces to pnpm.

## How it works (as built then)

- `pnpm-workspace.yaml` is added. `package-lock.json` is replaced by `pnpm-lock.yaml`.
- The `swap-package-links` scripts are removed. `publishConfig.directory` replaces them.
- Many `devDependencies` are added, because pnpm resolves dependencies strictly. Packages could no longer use hoisted ones by accident.
- The CI workflows are updated for pnpm.
- The docs and examples still use npm. The 16.0 migration guide gets a note about the switch (#11716).
- Follow-ups fix missing dependencies in the examples (#11704) and regenerate the lock file.

## Alternatives considered

Not recorded in the history.

## Consequences

- Contributors install with pnpm. Strict resolution exposes undeclared dependencies, which is why the PR adds so many.
- User-facing documentation stays on npm, so the two tools coexist.

## Open questions / not recorded

- Which specific npm workspace problems were meant. The PR gives no examples.
- Install-time or CI-time numbers. Not recorded.
