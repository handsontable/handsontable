# 0007. Style and control cells through "legend" rules that match cells by a function

- Status: Superseded by [0018](0018-renderers-editors-and-cell-types.md) (reconstructed from history)
- Date: 2012-04-27
- Evidence:
  - 822afe78f4 "legend - initial release" (2012-04-27)
  - 6a2258d7c4 "make possible to define highlighter in config options" (2012-05-11)
  - ed9b5657d3 "add / remove legend when needed" (2012-05-11)
  - 844f047c61 "legend was not recreated when set through updateSettings" (2012-05-11)
  - 3d41328b15 "bugfix: legend was not recreated after loadData" (2012-05-29)
  - 47db426ae1 "refactor: (breaking!) readOnly is not set using Legend anymore, now it is set using cells function" (2012-10-15)
  - 081fb171e2 "refactor: (breaking!) kill the legend feature. Use cell renderers instead" (2012-10-16)
  - CHANGELOG 0.7.0: "Features removed: Legend (use cell renderers instead)"

## Context

By April 2012 every cell was a plain `<td>` showing a string. The reason for adding conditional cell look and behavior (colors, tooltips, read-only cells) is not recorded in the commit message.

## Decision

Add a `legend` option: an array of rules. Each rule has a `match(row, col, data)` function and properties that apply to every matching cell, such as a style class, a title, an icon, and a read-only flag. The grid evaluates the rules on render and on change.

## How it works (as built then)

- README (0.6.0): "The `legend` option is an array of mixins that define multiple legends for the grid." Example from the README: `match: function (row, col, data) { return (row === 0); }`.
- Rules had to be re-applied after `loadData` and `updateSettings` (bugs fixed in 844f047c61 and 3d41328b15). A public method `refreshLegend` existed in 0.5.1.
- Read-only status was set through the legend. 47db426ae1 says so in its subject. The README of 0.6.0 describes `getCellMeta` as returning one property, `isWritable`.

## Alternatives considered

Not recorded in the history. The later replacement, per-cell renderers, was added about five months afterwards in e84258b677.

## Consequences

- The feature lasted from 2012-04-27 to 2012-10-16 and is Superseded. The records on cell types and on data bound by reference describe its replacement.
- 47db426ae1 moved `readOnly` to a `cells(row, col, prop)` function option first. 081fb171e2 then deleted the legend code, its CSS, and `LegendSpec.js`.
- The removal was announced in the 0.7.0 changelog with the note "this release has partial incompability with previous releases".
- Icons in legend rules were added in 0.5.1 (CHANGELOG: "allow icons in Legends"). The 0.7.0 changelog sends legend users to cell renderers.

## Open questions / not recorded

- Why legend was removed rather than extended is not recorded in the commit messages. The changelog says "use cell renderers instead". It does not say what was wrong with the legend design.
