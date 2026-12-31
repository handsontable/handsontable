# 0156. Chain the experimental npm publish to the develop pipeline and make the changelog gate path-aware

- Status: Accepted (reconstructed from history)
- Date: 2026-07-28
- Evidence:
  - 59d097ef7f "DEV-2057: give develop its own pipeline DAG ending in the experimental publish (#13119)" (2026-07-28)
  - 0bd12ce89e "DEV-2057: path-aware changelog gate — required for source changes, auto-pass otherwise (#13123)" (2026-07-28)
  - #13119, #13123
  - Related: the release flow record dated 2026-02-20 (publishing moved into GitHub Actions)

## Context

The experimental npm builds published from `develop` ran separately from the tests, so a publish could run on a commit whose checks had not finished. #13119 wants the publish to use exactly the sha that passed the tests. npm trusted publishing (OIDC) accepts one trusted-publisher configuration per package, and that configuration pins one workflow file name. That file must stay `publish.yml`, so publishing cannot move into the new `develop.yml`.

The changelog gate required an entry for every PR. #13123 changes it so that PRs which cannot affect users do not need one.

## Decision

1. `develop.yml` runs the tests as a DAG and then triggers `publish.yml` through `workflow_run`, passing the tested sha. `publish.yml` keeps its name and holds the publish permissions.
2. The changelog gate requires an entry only when a PR touches shippable source: `handsontable/src/**` or `wrappers/**`. Docs-only, test-only, and CI-only PRs pass automatically.

## How it works (as built then)

- The `develop` workflow has no elevated permissions. Only `publish.yml`, started by `workflow_run`, can publish.
- The gate logic lives in `.github/scripts/lib/changelog-gate.mjs`. It strips the `[skip changelog]` marker when it appears inside HTML comments, such as the PR template text, so the template no longer disables the gate.
- The orchestration style follows the modular pipeline of 2026-07-22.

## Alternatives considered

- Publishing from inside `develop.yml`: not possible under the single trusted-publisher rule above, as the PR explains.
- Keeping an entry mandatory for all PRs: replaced by the path rule. The PR gives no usage data.

## Consequences

- The experimental publish depends on the tested sha, so a failed test run stops the publish.
- The name `publish.yml` is a fixed constraint tied to the npm configuration, and renaming it needs a change on the npm side too.
- A source change under a path outside the two listed roots does not require an entry. Whether this was ever adjusted is Not recorded in the history.

## Open questions / not recorded

- Why the template marker bug was not found earlier. Not recorded in the history.
