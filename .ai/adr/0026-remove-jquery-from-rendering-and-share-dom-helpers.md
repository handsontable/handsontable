# 0026. Remove jQuery from the rendering path and share DOM helpers

- Status: Accepted (reconstructed from history)
- Date: 2013-03-19
- Evidence:
  - 04802a793e "performance: remove some part of jQuery dependency" (2013-03-19)
  - 3a8096acec (createTextNode; 2013-03-26)
  - 148b162a2b "add helper avoidInnerHTML" (2013-03-27)
  - 840f013542 "performance: move helpers into WalkontableDOM" (2013-03-27)
  - 82d198e343 (cloneNode; 2013-06-09)
  - eed83cfddf "performance: divide avoidInnerHTML into: fastInnerText. fastInnerHTML" (2013-06-16)
  - d560ff99f0 (`wtDom.index`, "up to 8x faster"; 2013-07-16)
  - 3847a00d20 "feature: expose Handsontable.Dom helper" (2013-10-01)
  - CHANGELOG 0.8.17, 0.9.5, 0.9.10, 0.9.19

## Context

Rendering a table calls DOM functions for every cell. In March 2013 the commits repeatedly carry the prefix "performance:", and they replace jQuery calls in that path.

## Decision

In the render path use plain DOM calls. Collect the helpers in `WalkontableDom` (Walkontable's DOM module) and let Handsontable call them. Expose them as `Handsontable.Dom` in October.

## How it works (as built then)

- Text goes in through `fastInnerText` or `fastInnerHTML`, which came from splitting `avoidInnerHTML` (eed83cfddf).
- Nodes are created with `createTextNode` and `cloneNode`, not through `$('<td>')`.
- `wtDom.index` finds a node's index among its siblings and is described in the commit as up to 8x faster than the jQuery call it replaced.
- jQuery stays in the core, the plugins and the date picker.

## Alternatives considered

Not recorded in the history. The commits give speed as the motive and show no benchmark numbers, except the "8x" note on `wtDom.index`.

## Consequences

- Walkontable holds the helper code, so Handsontable depends on it for DOM access.
- Public `Handsontable.Dom` makes the helpers part of the API surface from 0.9.19.
- Full removal of jQuery is not done in this period.

## Open questions / not recorded

- The measured gain for the whole render. Not recorded in the history.
