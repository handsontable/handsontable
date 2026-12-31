# 0178. Patches of the current line and LTS use one release flow

- Status: Accepted (reconstructed from history)
- Date: 2026-12-15
- Evidence:
  - 68133dd30f "DEV-4430: Release patches of the current line and LTS with one flow (#14666)" (2026-12-15)
  - 3f32d4b391 "DEV-4440: Refuse develop work in the base of a patch release (#14680)" (2026-12-16)
  - PRs #14666, #14680

## Context

Patches for the current line and for long-term-support lines were released differently.

## Decision

One workflow serves both. The line is derived from the version being released.

## How it works (as built then)

- `release-line.mjs` finds the line. `patch-merge-back.mjs` merges a patch back. `.ai/RELEASES.md` documents the flow.
- npm tags `lts-<major>` and `rc-lts-<major>` mark LTS builds.
- #14680 refuses a patch whose base contains develop work.

## Alternatives considered

Not recorded in the history.

## Consequences

- Known limit, per the pull request: a squashed merge of develop is not detected by the base check.

## Open questions / not recorded

- How often LTS lines are patched is not recorded.
