# 0135. Publish to npm with OIDC trusted publishing

- Status: Accepted (reconstructed from history)
- Date: 2025-10-29
- Evidence:
  - c713417ef0 "[CI] Establish a trust between npm OIDC (#11904)" (2025-10-29)
  - #11904

## Context

The publish workflow used a long-lived npm automation token. The PR says permanent tokens are less secure than short-lived tokens issued per job.

## Decision

Use npm trusted publishing through OIDC in the publish workflow.

## How it works (as built then)

- `publish.yml` gets `permissions: id-token: write`.
- The `NODE_AUTH_TOKEN` set from `NPM_PUBLISH_AUTOMATION` is removed.
- The job runs `npm install -g npm@11.6`, a version that supports trusted publishing. Inferred from the pinned version.

## Alternatives considered

Keep the automation token. This is the setup the PR replaces.

## Consequences

- No permanent publish token is stored in the repository secrets for this workflow. Inferred from the removed variable.
- Publishing depends on the trust setup on the npm side, which is not in the repository.

## Open questions / not recorded

- Whether other workflows still use tokens. Not checked.
- The trust configuration on npm. Not visible in git.
