# 0157. Playwright functional tests run on a six-leg theme-by-bundle matrix

- Status: Accepted (reconstructed from history)
- Date: 2026-08-13
- Evidence:
  - dd09805a0a "DEV-2190: Playwright E2E matrix parity with Puppeteer (theme × bundle) (#13163)" (2026-08-13)
  - e1b32c94cd "DEV-3405: Run theme- and bundle-insensitive Playwright specs on one declared leg (#13864)" (2026-10-15)
  - 9b55fb76b3 "DEV-2058: Run the frozen Jasmine suite on one leg on pull requests (#13887)" (2026-10-16)
  - 7a6c7d4c5f "DEV-3407: Prune the Playwright suite (duplicates, shape loops, over-declared legs) (#13918)" (2026-10-20)
  - 8693f34e8b "DEV-2055: Dev-owned test enforcement + one PR pipeline (#13065)" (2026-07-22, context)
  - PRs #13163, #13864, #13887, #13918

## Context

On 2026-07-22 the team declared that new end-to-end tests are written in Playwright and that the Jasmine/Puppeteer suite is frozen (8693f34e8b, before this period). The Playwright tier then ran three legs, one per theme (main, horizon, classic). The frozen suite ran each spec against the theme and the minified bundle. Migrating its specs (DEV-2183) needed the same coverage, or a migrated spec would test less than the original.

## Decision

The Playwright tier runs a matrix of three themes by two bundles (UMD and full-min), six legs. A spec runs on every leg unless it declares a narrower set.

## How it works (as built then)

- `tests/fixtures/test.ts` gets a `bundle` option. `playwright.config.ts` defines six projects, `e2e-<theme>` and `e2e-<theme>-min`.
- The fixtures read `?theme=` and `?bundle=` from an allowlist and fail loudly on an unknown value.
- The e2e-run-cache key hashes both bundles. `tests/AGENTS.md` was added in the same commit.
- Follow-ups narrowed the cost. Specs that do not depend on theme or bundle declare one leg (`tests/lib/leg-declarations.mjs`, THEMES_TAG and BUNDLES_TAG, #13864). Pull requests run the frozen Jasmine suite on one leg only, and all six legs run nightly (#13887, `e2e-nightly.yml`). A pruning pass removed 377 tests (#13918).

## Alternatives considered

Not recorded in the history. The pull request states the goal as parity with the Puppeteer matrix.

## Consequences

- Every new spec pays for six legs unless it declares otherwise. The declaration files, leg replay (`leg-replay.mjs`), and sharding exist to bound that cost. Inferred from the order of commits: the cost became visible within two months, because three follow-up pull requests in October cut legs.
- The nightly run covers all six legs. Pull requests do not.

## Open questions / not recorded

- The size of the CI time increase at the time of the change is not recorded in the commit.
- Why the nightly window is Tuesday to Saturday at 03:30 UTC is not recorded.
