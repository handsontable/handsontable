# 0123. Move documentation hosting from the OVH server to Netlify

- Status: Accepted (reconstructed from history)
- Date: 2024-11-18
- Evidence:
  - 6eb0244037 "Deploying the latest documentation to Netlify (#11174)" (2024-11-18)
  - 8d1d868fb3 "Remove Docs deployment to Netlify (#11386)" (2025-01-21); the subject line says it reverts #11174
  - b54c4aa369 "Docs netlify preview (#11540)" (2025-05-08)
  - ee43340ed3 "[Docs] Change staging documentation creation from Required Reviewers to labe… (#11623)" (2025-05-21)
  - 4a4578af06 "Script for releasing production documentation (#11626)" (2025-05-22)
  - 565a89d7b0 "Revert Docs staging (#11675)" (2025-06-16)
  - 1cd84b2921 "[Docs] netlify flaky deploy script on production (#11851)" (2025-09-22)
  - #11174, #11386, #11540, #11623, #11626, #11675, #11851

## Context

Per the PR for #11626, the documentation ran on a self-hosted OVH server. It used nginx and one Docker image for each documentation version. Staging used Docker too.

## Decision

Host the documentation on Netlify. The path took two tries: a first deployment in November 2024 was removed in January 2025, and a second one started with staging previews in May 2025.

## How it works (as built then)

- #11174 adds the workflow `docs-production-netlify-cli.yml` to deploy the latest documentation.
- #11386 removes that deployment.
- #11540 adds a staging preview on Netlify. The PR says it needs no Docker, gives each branch a unique URL, and cuts the job from about 23 to about 13 minutes.
- #11623 changes staging creation from a required-reviewer step to a label on the PR.
- #11626 adds a production release script, `docs/netlify/build_current_version.sh`.
- #11675 is titled "Revert Docs staging" and adds `docs-staging-ovh.yml`. Staging then appears to run on OVH again. The history read does not say why.
- #11851 fixes a flaky production deploy script on Netlify.

## Alternatives considered

Keep OVH with Docker for all environments. This is the setup before the change; the history does not record a comparison.

## Consequences

- Production documentation is built by a script on Netlify, not by a Docker image per version. Inferred from the #11626 PR text.
- Staging and production may run on different hosts after #11675.

## Open questions / not recorded

- Why #11386 removed the first deployment. The subject line says it reverts #11174 and no reason appears.
- Whether staging runs on Netlify or OVH at the end of 2025.
- How older documentation versions are served after the move.
