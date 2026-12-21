# 0046. Add a rows and columns grouping plugin and later remove it

- Status: Abandoned (reconstructed from history)
- Date: 2014-07-27 (added); 2015-09-09 (removed)
- Evidence:
  - 47ab64af60 "Grouping and ungrouping of rows or columns" (2014-07-27; refs #1463)
  - 815b7dd885, bcbc9e2f6c, 723271add3, d9d06a644c, c00cd53cf5, 1793c40614, f077b72692
  - 28458ee0fa "remove the Grouping plugin" (2015-09-09; about 2400 lines: `grouping.js` 1492 lines, a 651-line spec, demo, CSS, 25 lines in `core.js`)
  - 9263852126 merge of `feature/removeGrouping` (2015-09-11)
  - First contained in tag 0.11.4. First tag without it: 0.19.0

## Context

Issue #1463 asked for Excel-style grouping of rows and columns, with collapse and expand controls.

## Decision

Implement grouping as a plugin in July 2014.
Remove it in September 2015.

## How it works (as built then)

- One plugin file, `grouping.js`, with a spec and a demo, plus a small hook-in in `core.js`.
- The plugin also had its own CSS.
- The plugin was built in eight commits between 2014-07-27 and 2014-09-21, listed in the Evidence section.
- The removal commit deletes `grouping.js`, its spec, the demo page, the CSS, and the hook-in lines in `core.js` in one change.
- The merge two days later (9263852126) brings the removal into `develop`.
- Tag 0.11.4 is the earliest tag that contains the plugin, by creation date.

## Alternatives considered

- Not recorded in the history.

## Consequences

- Anyone who used the plugin from 0.11.4 to 0.18.x lost it on upgrade to 0.19.0. Inferred from the tags.
- Related functionality was handled differently in 2015: the collapsible columns work was added and then removed from the public tree (see that record).

## Open questions / not recorded

- Why it was removed. Not recorded in the history. The branch name `feature/removeGrouping` and the subject are all that is visible.
- Whether the removal was tied to the August 2015 removals. Not recorded.
