# 0161. Visual regression tests use reg-suit and Cloudflare R2 instead of Argos

- Status: Accepted (reconstructed from history)
- Date: 2026-09-01
- Evidence:
  - e7ff0dabb6 and 99d02bfbdf "DEV-2710: Replace Argos with reg-suit and Cloudflare R2 (#13313)" (2026-09-01)
  - PR #13313

## Context

Visual tests used Argos. The pull request gives its cost as about $1,000 a month and says the suite hit the screenshot cap, at about 1,545 screenshots per build.

## Decision

Screenshots are compared by reg-suit. Goldens and reports live in Cloudflare R2. Only the approval step of this change (the `visual-approved` label) was replaced two weeks later; see Consequences.

## How it works (as built then)

- Goldens are stored under `base/<branch>`. Each pull request run stores `pr-<n>/<sha>`.
- `regconfig.json` sets `enableAntialias` and `thresholdPixel: 150`.
- Fork pull requests cannot read the bucket with credentials, so `compare-fork.mjs` fetches goldens over anonymous HTTPS.
- A maintainer approved differences by adding the `visual-approved` label.
- Cost after the change: under $2 a month (pull request figure).

## Alternatives considered

- Self-hosting Argos: evaluated and rejected, per the pull request. The reason is not stated in the commits.

## Consequences

- The label model was superseded on 2026-09-16 by environment approval (see the record "Visual differences are approved through an environment, not a label").
- Determinism of captures became the team's own work (see that record).

## Open questions / not recorded

- Why `thresholdPixel` is 150 is not recorded.
