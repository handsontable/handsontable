# 0140. Run code freeze and release from GitHub Actions, and keep dist and languages out of git

- Status: Accepted (reconstructed from history)
- Date: 2026-02-20
- Evidence:
  - 917dbf4e0f "Introduce a new publishing flow for versions 17.0.0+." (2026-02-20)
  - 381a086dbb "Remove the `languages` folder from `git` + update the 17.0+ release workflow." (2026-02-24)
  - 8e8f9158fe "Reshape the release workflow - parallel NuGet, merge safety, improved Slack notification" (2026-03-11)
  - d77e06c1f3 "Add jsDelivr CDN cache purging and examples testing to the publish workflow." (2026-02-25)
  - 081ab11bc0 "Expand the publishing workflow with syncing the changelog with new changes and updating ..." (2026-03-02)
  - #12028, #12049
  - CHANGELOG 17.0.0: "Introduced a new publishing flow for versions 17.0.0 and above."

## Context

Until 16.x the code freeze and the release ran from local scripts (`npm run freeze` and `npm run release`), and the built `dist` directory of the `handsontable` package was committed. The PR description for #12028 gives these as the starting point.

## Decision

From 17.0.0, freeze and release are GitHub Actions workflows. LTS versions live on LTS branches. `dist` is ignored by git, `npm run freeze` and `npm run release` are deleted, and the generated `languages` folder is removed from git too.

## How it works (as built then)

`.github/workflows/publish.yml` has three scenarios (from the PR text):

- Pre-release: runs after a green "Tests" workflow on `develop` and publishes to npm with the `experimental` tag, version `0.0.0-next-[commit_hash]-[date]`.
- First RC: triggered by creating a GitHub Release marked prerelease, named `X.Y.Z-rc`. It creates `release/X.Y.Z`, sets `X.Y.Z-rc1`, builds, tests through the reusable `test.yml`, and publishes after a manual approval.
- Subsequent RC and stable: triggered by pushes to `release/**` and by a GitHub Release. Stable stamps the date and version in the changelog.

Later commits add NuGet package generation (`generate-nuget-package.sh`, rewritten in Node), changelog extraction into release notes, jsDelivr cache purging, example tests in the workflow and a Slack notification with the docs URL (d57b467c7a, 2026-05-08).

## Alternatives considered

- Not recorded in the history. The PR says NuGet automation and LTS-branch release automation were "not included in this PR (yet)".

## Consequences

- Releases need no local tooling, and the release branch carries the version.
- The workflow needed many follow-ups in March (NuGet package version, "merge safety"), visible as separate commits.
- The pre-release job is chained to a workflow name; the 2026-07 pipeline change re-chained it (see the record on the develop pipeline).

## Open questions / not recorded

- Why LTS branches replace tags. Not recorded in the history.
