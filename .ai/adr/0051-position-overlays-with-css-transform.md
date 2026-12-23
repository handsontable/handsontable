# 0051. Position overlay tables with CSS3 transform

- Status: Accepted (reconstructed from history)
- Date: 2014-11-18
- Evidence:
  - 3c9e0214a1 and 9e4f55968c "Changed position fixed to absolute" (2014-07-24 and 2014-07-28)
  - 69d07f39a6 "Overlays position changed from absolute to CSS3 transform #DOM-15" (2014-11-18)
  - 6328c7fafc "Changed transform to 3d, to boost performance by GPU usage" (2014-11-19)
  - Issue #1629 "Annoying parallax effect in WebKit"

## Context

Frozen rows and columns are clone tables laid over the master table (see the DragDealer record).
While scrolling in WebKit, the clones lagged behind the master table.
Issue #1629 titled this a "parallax effect" and proposed `position: absolute` in place of `position: fixed`.

## Decision

Switch the clones from `fixed` to `absolute` (July 2014), as the issue proposed.
Then move them with CSS transforms (November 2014), changing to `translate3d` one day later.
The history does not say why the team went beyond the issue's proposal.

## How it works (as built then)

- `Handsontable.Dom.setOverlayPosition` in `src/dom.js` sets the offset. IE8 and IE9 use `top` and `left`. Other browsers use `translate3d`.
- The commit message for 6328c7fafc gives the reason for 3d: "to boost performance by GPU usage".
- The helper is still present at tags 0.14.0 and 0.20.2.

## Alternatives considered

- `position: fixed`. This was the original state and the cause of the issue.
- `position: absolute` with `top` and `left`. Used from July to November 2014 and kept for old IE.
- 2D `translate`. Used for one day.

## Consequences

- Old IE keeps a separate code path.
- Overlay position is a property written by script at every scroll. At tag 0.14.0 the top, left, and corner overlay classes all call `Handsontable.Dom.setOverlayPosition`.

## Open questions / not recorded

- Benchmarks. Not recorded in the history.
- Whether issue #1629 was closed by the transform change. Not recorded in the commits.
