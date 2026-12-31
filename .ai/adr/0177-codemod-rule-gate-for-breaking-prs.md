# 0177. A breaking pull request must carry a codemod rule or a stated reason

- Status: Accepted (reconstructed from history)
- Date: 2026-12-14
- Evidence:
  - 131467a1ab "DEV-4355: Block a breaking PR that has no codemod rule or stated reason (#14648)" (2026-12-14)
  - PR #14648

## Context

The convention to add a codemod rule lived in `.ai/BREAKING-CHANGES.md`. A replay in the pull request found that 4 of 11 breaking-labeled pull requests had no rule.

## Decision

A job in `checks.yml` blocks a breaking-labeled pull request that has no rule, unless the description says why.

## How it works (as built then)

- The marker `[no codemod rule: <reason>]` in the description passes the gate.
- A `codemod-rule` skill guides writing the rule.

## Alternatives considered

Keeping the convention only: not chosen after the replay figure.

## Consequences

- Authors of breaking changes carry the migration work.
- The gate trusts the breaking label, so an unlabeled breaking change is not caught. The advisory check (2026-09-29) targets that case.

## Open questions / not recorded

- Whether the gate has blocked a pull request in practice is not recorded.
