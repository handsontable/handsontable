# 0131. Add a Dialog plugin as the shared modal system for plugin UI

- Status: Accepted (reconstructed from history)
- Date: 2025-08-22
- Evidence:
  - fce5825435 "Dialog Plugin: Core Modal System (#11754)" (2025-08-22)
  - d559a5ff03 "Data Loading Plugin (#11792)" (2025-09-01)
  - 39a69470e6 "Add a new `template` option to Dialog (#11902)" (2025-11-07)
  - de065b9163 "EmptyDataState Plugin (#11879)" (2025-11-07)
  - #11754, #11792, #11902, #11879
  - CHANGELOG 16.1.0 and 16.2.0

## Context

Plugins that show messages over the grid each needed their own overlay. The PR states the purpose as a centralized modal, to avoid per-plugin solutions.

## Decision

Add a `Dialog` plugin that other plugins can build on.

## How it works (as built then)

- Files: `plugins/dialog/dialog.js` and `ui.js`.
- Options: `content`, `customClassName`, `background`, `contentBackground`, `contentDirections`, `animation`, and `closable`.
- #11792 adds the Loading plugin. It requires Dialog to be enabled through `dialog: true`.
- #11902 adds a `template` option to the dialog.

## Alternatives considered

A separate overlay per plugin. This is the situation the PR set out to avoid.

## Consequences

- Loading builds on Dialog, so enabling it needs the dialog setting.
- The EmptyDataState plugin, added in 16.2, has its own `ui.js` and does not import Dialog. This is verified from its imports. The reason is not recorded.

## Open questions / not recorded

- Why EmptyDataState does not reuse Dialog.
- Whether other plugins plan to move onto Dialog.
