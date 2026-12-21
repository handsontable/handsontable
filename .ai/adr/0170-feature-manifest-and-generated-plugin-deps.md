# 0170. Features are declared in a manifest that generates plugin dependencies

- Status: Accepted (reconstructed from history)
- Date: 2026-11-02
- Evidence:
  - 87ac93d0ad "DEV-3655: Add the feature manifest and generate PLUGIN_DEPS from it (#14094)" (2026-11-02)
  - PR #14094

## Context

Plugin dependencies were written by hand. The pull request says license keys will list the features they unlock, so features need stable identities.

## Decision

Each feature declares itself in a `feature.json` file next to its source. A build step collects them into `dist/manifest.json` and generates `PLUGIN_DEPS`.

## How it works (as built then)

- 118 entries in 57 source files (pull request figures).
- `released-tokens.json` records shipped feature tokens and only grows, so a released name cannot be reused or dropped silently.
- Breaking: `Loading` now requires `Dialog`, and initialization throws if it is missing.

## Alternatives considered

Not recorded in the history.

## Consequences

- The manifest is the base of the license tier gating that follows (see those records).
- Declared dependencies are enforced at init.

## Open questions / not recorded

- How a plugin's token name is chosen is not recorded.
