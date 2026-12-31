# 0164. Test weakening and presence gates are matcher-aware and block in CI

- Status: Accepted (reconstructed from history)
- Date: 2026-09-07
- Evidence:
  - 8518dce8fa "DEV-2766: Flag matcher downgrades and widened tolerances in the weakening gate (#13348)" (2026-09-07)
  - c7197f9159 "DEV-2764: Lint setTimeout and frame-count waits as fixed sleeps (#13349)" (2026-09-07)
  - 100a5df375 "DEV-2765: Ratchet warn-level determinism rules on added spec lines (#13350)" (2026-09-07)
  - 6c6da93826 "DEV-2767: Add advisory presence-gate warnings and scorer smells (#13351)" (2026-09-08)
  - 0684c14885 "DEV-3066: Make the presence gate require a matching test and block in CI (#13628)" (2026-09-28)
  - PRs #13348, #13349, #13350, #13351, #13628

## Context

DEV-2055 (2026-07-22) added gates against weakened and missing tests. The weakening gate blocked only in the pre-push hook. In CI it ran with `GATE_MODE: warn`.

## Decision

The gates inspect what a change does to assertions and block in CI.

## How it works (as built then)

- The weakening gate flags matcher downgrades and widened tolerances. A deleted test no longer counts as coverage.
- Fixed sleeps (`setTimeout`, frame-count waits) are linted as such. Warn-level determinism rules are ratcheted on added spec lines only.
- The presence gate first warned (advisory, plus smells in the scorer), then required a matching test and blocked in CI (#13628).
- A `Refactor-only:` commit trailer waives only the files of its own commit. A pull request can use `[refactor-only: reason]` in its description.

## Alternatives considered

Not recorded in the history.

## Consequences

- The gate rejects a weaker assertion even when the test count stays the same.
- A waiver needs a stated reason.

## Open questions / not recorded

- The false-positive rate is not recorded.
