# 0150. Host the documentation on Cloudflare Pages with a worker for routing and headers, and drop Netlify

- Status: Accepted (reconstructed from history)
- Date: 2026-05-27
- Evidence:
  - a42a30339e "DEV-1787: Add Cloudflare Pages preview deployments for docs PRs" (2026-05-27)
  - 1f520e11b7 "fix(docs): correct three Cloudflare worker redirect bugs flagged by bugbot" (2026-05-28)
  - 9bb3a18ba6 "fix(ci): deploy docs to Cloudflare Pages apex, not previews" (2026-06-22)
  - 73344979bb "feat(docs): emit docs-owned Content-Security-Policy + security headers from Pages worker" (2026-06-25)
  - a0c3fc3066 "DEV-1969: Add latest-version redirect to Cloudflare docs worker" (2026-06-30)
  - 203c6fa671 "ci(docs): migrate documentation deployment fully to Cloudflare Pages, remove Netlify" (2026-07-03)
  - a26bed2b8a "DEV-1969: Always deploy Cloudflare worker (fix docs redirect outage)" (2026-07-02)
  - #12639, #12818, #12825, #12916, #12917

## Context

After the move to Astro the docs were deployed to Netlify, with Netlify edge functions and `_redirects` rules for routing (cookie-based framework routing, legacy versioned HTML redirects, recipe slug fixes and a HyperFormula redirect, per #12639).

## Decision

Deploy docs previews to Cloudflare Pages, first next to Netlify and then alone. A Cloudflare Pages `_worker.js` re-implements the seven Netlify edge functions and the redirect rules, and later also sets the Content-Security-Policy and security headers. The final commit removes Netlify from staging and production.

## How it works (as built then)

- Stage 1 (2026-05-27): the `docs-staging` workflow also deploys to the Cloudflare Pages project `handsontable-docs-staging`, branch `pr-{number}`. All Cloudflare steps had `continue-on-error: true` so a failure could not block Netlify. `docs/cloudflare/ensureProject.mjs` creates the project and `deleteDeployments.mjs` cleans up when a PR closes.
- Stage 2 (2026-06-22 to 06-30): production deploys go to the Pages apex; the worker emits a docs-owned CSP; a latest-version redirect is added.
- Stage 3 (2026-07-03): staging and production deploy to Cloudflare only. Review comments on #12818 led to removing `continue-on-error` from the deploy step, because a failed deploy left the job green.
- The worker's rules are documented in `docs/cloudflare/README.md`, replacing the deleted Netlify edge-function readme.
- A worker deploy failure caused a redirect outage that was fixed by always deploying the worker (a26bed2b8a).

## Alternatives considered

- Staying on Netlify: not discussed in the history. Not recorded.

## Consequences

- Routing logic lives in one JavaScript file that has to be kept in step with the docs URL scheme.
- The same worker governs the CSP, so adding any external script or frame host needs a worker edit (for example the Figma embed host and the assistant backend, 42a5ef3778 and c3e6e35f59).

## Open questions / not recorded

- The reason for leaving Netlify. Not recorded in the history.
