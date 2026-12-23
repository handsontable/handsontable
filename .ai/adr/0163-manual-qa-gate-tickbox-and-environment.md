# 0163. The manual-QA gate is a pull request tickbox plus an environment approval

- Status: Accepted (reconstructed from history)
- Date: 2026-09-03
- Evidence:
  - d2bbcd9ede "DEV-2063: Manual-QA gate — PR tickbox + environment approval (#13179)" (2026-09-03)
  - 8693f34e8b "DEV-2055: Dev-owned test enforcement + one PR pipeline (#13065)" (2026-07-22, replaced design)
  - PR #13179

## Context

The DEV-2055 design for manual QA was a red job that a `/manual-qa passed` comment cleared.

## Decision

A pull request that needs manual QA lists it in a tickbox. A job then requires approval of a GitHub environment named `manual-qa`. This replaces the comment command.

## How it works (as built then)

- The job asserts through the approvals API that the environment was approved. It fails closed: if the API says nothing, the gate stays red.
- It is evaluated once per run, not on every event.
- A `Manual QA required` label marks pull requests that need it.

## Alternatives considered

The comment command, kept until this change. The reasons against it are not recorded in the history.

## Consequences

- Manual QA is a recorded approval, visible in the run.
- The same pattern (environment approval, fail-closed) was reused for visual differences two weeks later.

## Open questions / not recorded

- Who may approve the environment is configured in GitHub settings, not in the repository.
