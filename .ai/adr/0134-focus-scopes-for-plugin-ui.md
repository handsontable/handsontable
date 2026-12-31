# 0134. Manage keyboard focus for plugin UI with focus scopes

- Status: Accepted (reconstructed from history)
- Date: 2025-10-20
- Evidence:
  - 204228ef69 "Improve focus handling for external grid UI components (#11804)" (2025-10-20)
  - #11804
  - CHANGELOG 16.2.0

## Context

Plugins in 16.1 and 16.2 add UI around the grid, such as pagination controls and dialogs. This is inferred from the plugin records. The PR title says the focus handling for "external grid UI components" needed improvement.

## Decision

Replace the single focus manager with a set of focus scopes. A plugin registers a scope for its UI, and the manager moves focus between the grid and the scopes.

## How it works (as built then)

- `src/focusManager/` is split into `grid.js`, `scope.js`, `scopeManager.js`, `eventListener.js`, `constants.js`, and `index.js`. The old `focusManager.js` is gone and the focus catcher shrinks.
- A plugin registers a scope with `runOnlyIf` and `onActivate` callbacks.
- The shortcut context switches to the scope name, so shortcuts apply to the active scope.
- Tab and Shift+Tab are handled across the scopes.

## Alternatives considered

Not recorded in the history.

## Consequences

- Plugin UI can take part in Tab order and shortcut contexts without special cases in core.
- Focus code now spans several modules.

## Open questions / not recorded

- Which plugins use scopes at the end of 2025. Not checked.
