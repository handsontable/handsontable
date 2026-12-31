# 0165. Flaky Playwright specs go to an owned, expiring, capped quarantine, and a ledger tracks flakes

- Status: Accepted (reconstructed from history)
- Date: 2026-09-11
- Evidence:
  - 2e003a90cb "DEV-2829: Add the cross-run flake ledger published to GitHub Pages (#13433)" (2026-09-11)
  - e960a574b2 "DEV-2830: Add an owned, expiring, capped quarantine for flaky Playwright specs (#13434)" (2026-09-11)
  - d2c9f7f1a0 "DEV-2828: Name failed Puppeteer specs in annotations and probe them alone (#13432)" (2026-09-11)
  - PRs #13432, #13433, #13434

## Context

Flaky specs were either retried or skipped. Skipped tests rarely return.

## Decision

A flaky spec may be quarantined, but only with an owner, an expiry date, and within a cap. Never `.skip`. A ledger publishes the flake history across runs.

## How it works (as built then)

- `tests/fixtures/quarantine.ts` exports `quarantined('DEV-1234', '2026-10-08', 'why')`.
- Expiry is at most 30 days away. At most 6 distinct tests may be quarantined. It applies to the Playwright tier only.
- `failOnFlakyTests` stays on. An expired quarantine that now passes warns and does not fail.
- The flake ledger is published to GitHub Pages (test-health).
- For the frozen Puppeteer suite, failed specs are named in annotations and probed alone (#13432).

## Alternatives considered

`.skip` and retries: not allowed or kept as before. The history gives no further comparison.

## Consequences

- The cap forces fixes when it fills.
- The a11y findings ledger later reused the test-health site (see that record).

## Open questions / not recorded

- Why 30 days and 6 tests were chosen is not recorded.
