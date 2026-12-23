# 0109. Released docs are deployed from per-version branches as Docker images

- Status: Accepted (reconstructed from history)
- Date: 2022-07-14
- Evidence:
  - 260b278b65 "Change the Docs deployment architecture (#9651)" (2022-07-14)
  - 18f1847015 "Improve Docs building time by ~200%!!! (#9676)" (2022-07-15)
  - 98678d6b91 "Implement redirect mechanism to the pages between different Docs versions (#10163)" (2022-12-16)
  - #9651; changelog issue 9570

## Context

This replaces the deployment flow of the new docs engine (2021-07-08). There, merging a change under `docs/**` into `develop` triggered a deployment of the public docs. Docs for unreleased features and docs for released versions shared one path.

## Decision

Deploy released docs from `prod-docs/{MAJOR}.{MINOR}` branches. Keep the next, unreleased docs on `develop` and deploy them by hand to staging only.

## How it works (as built then)

- A push to a `prod-docs/*` branch builds and deploys that version. Branches listed in the PR: 9.0, 10.0, 11.0, 11.1, 12.0, 12.1.
- Each version builds into its own Docker image, so an old version needs no rebuild when a new one ships.
- A JSON file lists versions and canonical URLs. Pages read the version through `{{$page.currentVersion}}`.
- The API reference is generated automatically at the end of the release script.
- The PR names one drawback: already released docs have no staging step.
- A day later a build-time change cut the build time by what the title calls about 200 percent (#9676).

## Alternatives considered

Not recorded in the history.

## Consequences

- Fixing a typo in released docs needs a change on the matching `prod-docs` branch.
- Redirects between versions were added later (December 2022).
- Each release adds one more branch and image to maintain. Inferred from the design.

## Open questions / not recorded

- Why the PR chose branches over a version folder in one branch. Not recorded in the history.
