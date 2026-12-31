# 0130. Add an initialState option for settings that cannot be applied twice

- Status: Accepted (reconstructed from history)
- Date: 2025-08-13
- Evidence:
  - 658e90b251 "Add support for a new `initialState` option (#11777)" (2025-08-13)
  - 8af52abe83 "add initialState explanation to react guides (#11791)" (2025-08-26)
  - #11777, #11791
  - CHANGELOG 16.1.0

## Context

Some options, such as `manualColumnMove`, are not idempotent. Applying them again through `updateSettings` changes the result. Wrappers pass settings again on each render, which makes this a problem for them. Inferred from the option's stated purpose; the wrapper reasoning is the main use named.

## Decision

Add an `initialState` option. Its values apply once, at initialization. Normal settings win over `initialState` values, and `updateSettings` ignores it.

## How it works (as built then)

- `core.js` builds the settings with `mergedUserSettings = {...userSettings.initialState, ...userSettings}`.
- Because user settings come second, they override `initialState`.
- The Angular wrapper has one changed line for the option. The React guides explain it (#11791).

## Alternatives considered

Not recorded in the history.

## Consequences

- Wrappers have a place to put one-time state without it being re-applied.
- The option is ignored after creation, so changing it later has no effect.

## Open questions / not recorded

- Which options the team considers non-idempotent, beyond the example. Not recorded.
