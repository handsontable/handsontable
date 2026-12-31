# 0058. Split the context menu plugin into command, cursor, items, and menu classes

- Status: Accepted (reconstructed from history)
- Date: 2015-07-31
- Evidence:
  - 705e84e181 (2015-07-31; commit subject is a single period)
  - fa1bb3314e "Refactor contextMenu" (2015-08-18)
  - 3c8b8b17ff (merge)
  - df54e47a14 "Chnages for support for DropdownMenu" (2015-08-19; adds `demo/dropdownmenu.html`)
  - ce1e254942 merge of `feature/dropdown-menu`
  - 5198f5b879 "Added support for disableSelection in contextMenu/dropdownMenu" (2015-09-16)
  - First contained in tag 0.17.0

## Context

The context menu was one file, `contextMenu.js`.
By July 2015 it held the menu rendering, the items, the commands, and the cursor logic together.

## Decision

Split the plugin into classes in `src/plugins/contextMenu/`.
Keep the plugin class as the entry point.

## How it works (as built then)

- 705e84e181 adds `commandExecutor.js`, `cursor.js`, `itemsFactory.js`, `menu.js`, `predefinedItems.js`, and `utils.js`. `contextMenu.js` shrinks by about 1300 lines.
- Commit df54e47a14 (three weeks later) changes `menu.js`, `cursor.js`, `contextMenu.js`, and `predefinedItems.js`, and adds the dropdown demo.
- The dropdown demo `demo/dropdownmenu.html` exists at tag 0.20.2.
- The refactor was followed by a second pass on 2015-08-18 (fa1bb3314e) and a merge (3c8b8b17ff).

## Alternatives considered

- Not recorded in the history.

## Consequences

- The menu code could be reused for a second menu type within three weeks of the split. This is inferred from the order of commits; the commit subjects do not state it as the goal.
- Items such as the comments entries and copy and paste (see their records) are defined through `predefinedItems.js`. Inferred from the file name.

## Open questions / not recorded

- The purpose of the split. The commit subject is only ".". Not recorded in the history.
- Where a dropdownMenu plugin source file lives at 0.20.2. A path search for `src/plugins/dropdownMenu*` found no history, so the commits about it could not be resolved to a separate plugin. Not resolved.
