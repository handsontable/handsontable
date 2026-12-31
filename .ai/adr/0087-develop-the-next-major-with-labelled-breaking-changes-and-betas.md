# 0087. Collect 8.0.0 breaking changes on develop, ship betas, and test from a pre-release branch

- Status: Accepted (reconstructed from history)
- Date: 2019-10-29
- Evidence:
  - 05db56b5cc "[8.0.0] Breaking change - Added 4 new hooks to collapsibleColumns plugin (#6203)" (2019-10-29)
  - 80459c2af7 "[8.0.0] Breaking change - changed the order of arguments in beforeColumnResize and beforeRowResize hooks (#6090)" (2019-10-31)
  - cd76da8dce "8.0.0-beta.1" (2019-11-14)
  - 5a1457f9e8 "Sync for the `develop` with the `pre-8.0.0-beta.2` (#6901)" (2020-05-18)
  - 81f00c86e1 "Build revision 7 of the branch for tests" (2020-05-21)
  - 789f84e83f "Add the pre-8.0.0-beta.2 revision 22 build files and updated package-lock." (2020-07-10)
  - 2df4c4cf97 "8.0.0-beta.2" (2020-07-15)
  - 75f233f410 "8.0.0" (2020-07-28)
  - Issue #6465 "8.0.0 release" (a checklist of work to finish before the release)

## Context

Between 7.0.0 (March 2019) and 8.0.0 the code base absorbed many breaking changes: the index mapper, cell meta manager, source data API, and renderable indexes (see the records on those topics). These could not ship in a 7.x minor release. The reason for the specific process is not recorded; the history only shows what the process was.

## Decision

Keep `develop` as the line for the next major version. Prefix the subject of each breaking commit with `[8.0.0] Breaking change`. Publish beta releases, and use long-lived pre-release branches for work that needs testing before a beta.

## How it works (as built then)

- Commit subjects such as the two above carry the `[8.0.0] Breaking change` prefix and, where applicable, a pull request marked "Breaking change" in the template. Only a few commits use the prefix in the log of this period. Other breaking pull requests (for example #6678) state it in the pull request body instead.
- `8.0.0-beta.1` (2019-11-14) was a version bump on `develop`. `8.0.0-beta.2` followed eight months later (2020-07-15).
- Between the two betas a branch named `pre-8.0.0-beta.2` was synced back to `develop` (#6901), and its build output was committed on that branch. Commit subjects "Build revision 7 of the branch for tests" and "Add the pre-8.0.0-beta.2 revision 22 build files" show at least 22 builds, each committing `dist/handsontable*.js` and `.css` files, so that other repositories and testers could consume a build.
- Issue #6465 lists the remaining tasks before 8.0.0, among them the hidden-index refactors, removal of dependencies between plugins, deprecation warnings, a warning for removed hooks (see the deprecation record), dependency updates, and a migration guide for breaking changes.

## Alternatives considered

Not recorded in the history.

## Consequences

- `develop` carried unreleased breaking changes for about 21 months (March 2019 to July 2020 for 8.0.0 itself). Minor releases 7.1 to 7.4 were cut in the same time; the history does not show from which branch (not recorded).
- Committing build output on pre-release branches adds very large diffs (the `.js` bundles change by tens of thousands of lines in one commit).
- The 8.0.0 migration material lives in release notes and `CHANGELOG.md`, which starts at 8.0.0.

## Open questions / not recorded

- Why beta.2 came eight months after beta.1.
- Whether the `[8.0.0] Breaking change` prefix was a written rule; only the commits show it.
