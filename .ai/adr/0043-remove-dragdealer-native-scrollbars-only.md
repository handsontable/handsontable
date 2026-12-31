# 0043. Remove DragDealer virtual scrollbars and use native scrollbars only

- Status: Accepted (reconstructed from history)
- Date: 2014-04-01
- Evidence:
  - 8385f30dde "remove DragDealer (only native scrollbars from now on)" (2014-04-01; removes `dragdealer.js`, `jquery.mousewheel.js`, about 1400 lines in total)
  - 93606c7466 "initial release of Native Scrollbars feature (experimental, don't use yet)" (2013-05-23)
  - 71776aa3dd rename of `WalkontableScrollbarNative` to `WalkontableOverlay` (2013-12-18)
  - 0975a5ec31 "remove legacy scrollH, scrollV settings (#1594)" (2014-07-24)
  - 4b1e8e0758 (2014-10-21; `height` and `width` stop being Walkontable settings)
  - First contained in tag 0.11.0-beta1

## Context

Handsontable drew its own scrollbars with the DragDealer library and read the mouse wheel with a jQuery plugin.
Native scrollbars were added on 2013-05-23 behind the `nativeScrollbars` setting and marked experimental.
Both paths existed for about ten months.

## Decision

Delete the DragDealer path.
The browser's native scrollbars are the only scrolling mechanism from 0.11.

## How it works (as built then)

- The commit removes `dragdealer.js`, `jquery.mousewheel.js`, and the `nativeScrollbars` gate in the Walkontable settings.
- The class that handled native scrolling was renamed from `WalkontableScrollbarNative` to `WalkontableOverlay` (December 2013). Frozen rows and columns are drawn as clone tables placed over the master table.
- Follow-up commits removed the old `scrollH` and `scrollV` settings in July 2014 and moved sizing out of Walkontable in October 2014.

## Alternatives considered

- Keep both modes behind the setting. This was the state until 1 April 2014. The history does not record why it ended.
- No other alternative is named.

## Consequences

- Scroll position is owned by the browser. Later work (see the separate scroll containers record) syncs clone tables to it.
- Code size fell by roughly 1400 lines in one commit.

## Open questions / not recorded

- The reason for removing DragDealer. Not recorded in the history. Inferred from the order of commits: native scrollbars had been available for months and the removal followed the first 0.11 beta cycle.
- Browser or device issues that drove the change. Not recorded in the history.
