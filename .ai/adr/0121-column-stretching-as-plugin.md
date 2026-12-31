# 0121. Move column stretching from Walkontable into a StretchColumns plugin

- Status: Accepted (reconstructed from history)
- Date: 2024-10-29
- Evidence:
  - 4c8e3b12b4 "Move column stretching logic to a new plugin (#11210)" (2024-10-29)
  - #11210
  - CHANGELOG 15.0.0

## Context

Column stretching (the `stretchH` behavior) lived inside Walkontable, in `walkontable/src/utils/columnStretching.js` and in `table.js`. The PR for #11210 says this logic did not use the index mapper, had bugs with hidden or reordered columns, and could not be removed from a bundle.

## Decision

Move column stretching into a new `StretchColumns` plugin and delete the Walkontable implementation.

## How it works (as built then)

- The plugin lives in `handsontable/src/plugins/stretchColumns` and is registered in `plugins/index.js`.
- `walkontable/src/utils/columnStretching.js` is removed. The stretching code in `table.js` is removed.
- The PR says the plugin uses the index mapper, which is the stated fix for hidden and reordered columns.
- The PR says plugins can be left out of a bundle, so apps that do not stretch columns can drop the code.
- The PR reports scroll and render speed 30–40% better, measured on the author's PC.
- The plugin uses workarounds for a Walkontable bug in viewport width. The PR names an unfinished branch for a general fix, `feature/dev-issue-567-viewport-fix`.

## Alternatives considered

Not recorded in the history beyond the unfinished general viewport fix named above.

## Consequences

- Stretching now follows the plugin lifecycle (enable, disable, update) like other plugins.
- The workarounds stay in the plugin until the Walkontable viewport bug is fixed. Inferred from the PR text.

## Open questions / not recorded

- Whether the viewport-width bug was fixed later. Not checked.
- Whether the 30–40% figure holds on other machines. The PR gives one local measurement.
