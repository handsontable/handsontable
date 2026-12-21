# 0162. Agent knowledge lives in scoped AGENTS.md files and short skills

- Status: Accepted (reconstructed from history)
- Refines: [0148](0148-three-layer-agent-knowledge-structure.md)
- Date: 2026-09-03
- Evidence:
  - 422e493131 "DEV-2621: Bootstrap linked worktrees for agent sessions (#13238)" (2026-08-25)
  - 86fc3d8a6c "DEV-2747: Add per-plugin AGENTS.md knowledge files (#13335)" (2026-09-03)
  - f26f60518b "DEV-2926: Fix stale agent guidance and slim the always-loaded AGENTS.md (#13507)" (2026-09-15)
  - 0555dca6a3 "Align agent guidance with team rules and simplify shared skills (#13746)" (2026-10-05)
  - PRs #13238, #13335, #13507, #13746

## Context

The first root AGENTS.md was added on 2026-03-10 (before this period). Agents working in one plugin had to load unrelated guidance, and some of it was out of date.

## Decision

Guidance sits next to the code it describes. Each plugin and each package has its own `AGENTS.md`, with `CLAUDE.md` as a symlink to it. The root file stays short. Skills under `.claude/skills/` are short, have one source of truth, and drop steps that do nothing.

## How it works (as built then)

- #13335 adds `AGENTS.md` for 44 of 44 plugins.
- #13507 removed stale facts from the root file and slimmed it. Per the pull request, models follow filters in the text literally, so a wrong filter caused wrong behavior.
- #13746 shortened skills and removed no-op steps. Per the pull request it was checked by a token diff and the tooling tests, not by an agent evaluation.
- #13238 bootstraps linked git worktrees so that an agent session starts with dependencies in place.

## Alternatives considered

Not recorded in the history. One large root file was the state before.

## Consequences

- A change to a plugin should update that plugin's AGENTS.md. No automated check of this is recorded in the period.
- The shortened skills have no behavioral evaluation.

## Open questions / not recorded

- How agents performed before and after is not recorded.
