# 0034. Offer native browser scrollbars through overlay clones

- Status: Accepted (reconstructed from history)
- Date: 2013-05-23
- Evidence:
  - 93606c7466 "feature: initial release of Native Scrollbars feature (experimental, don't use yet)" (2013-05-23)
  - bf8e6267f3 "native scroll - more usable version (needs performance improvements)" (2013-09-16)
  - 91655fcbed "divide native scrollbar into 3 files" (2013-10-20)
  - 9121e0947c "Fixed columns in with native scrollbars" (2013-12-16)
  - 235455895e "internal feature: new option `debug = true|false` shows WalkontableDebugOverlay (makes it easier to debug issues with native scroll)" (2013-12-17)
  - a0e4cbc839 "refactor cloneDirection (string) to cloneOverlay (object)" (2013-12-18)
  - 71776aa3dd "rename WalkontableScrollbarNative to WalkontableOverlay" (2013-12-18)
  - CHANGELOG 0.9.2, 0.9.18, 0.10.0-beta1, 0.10.0-beta3 ("By next major version (0.11.0) native scrolling will become default")

## Context

Walkontable drew its own scrollbars with Dragdealer (a draggable-handle script under `3rdparty/`). The commit that opens the feature calls it experimental.

## Decision

Add the option `nativeScrollbars`. The grid sits in a container with the browser's scrollbars. Fixed rows and columns are drawn by clones of the table.

## How it works (as built then)

- Classes: `WalkontableScrollbars`, `scrollbarNativeVertical`, `scrollbarNativeHorizontal`, `scrollbarNativeCorner`.
- The overlay file (`_overlay.js`) has `makeClone`, which creates a fixed-position clone table with its own `Walkontable({cloneSource, cloneOverlay, table})`.
- A clone shows the fixed part (top rows, left columns, corner) and stays in place while the main table scrolls.
- The old scrollbars remain the default through 2013.

## Alternatives considered

Not recorded in the history.

## Consequences

- The planned default switch for 0.11.0 is stated in the changelog. Later history is not chased here.
- Several commits between May and December fix performance and fixed-column behavior.
- Every clone is a second Walkontable instance. Inferred from `makeClone`.

## Open questions / not recorded

- Why native scrollbars were wanted. The commit title says only "experimental". Not recorded in the history.
- Rendering cost of clones. Not recorded in the history.
