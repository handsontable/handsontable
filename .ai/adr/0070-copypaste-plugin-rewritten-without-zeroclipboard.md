# 0070. The CopyPaste plugin is rewritten and drops ZeroClipboard

- Status: Accepted (reconstructed from history)
- Date: 2017-05-19
- Evidence: 5778344add "Rewrite: copyPaste plugin, first part of changes. #4234" (2017-05-19); a0cdcf5131 "Rewrite: CopyPaste plugin + tests. #4234" (2017-05-30); 0a93b89f19 (2017-06-21); 58acacd19d (TypeScript definitions, 2017-06-21); 847816b0f7 and 1ccdda1793 (2017-07-10, "trigger paste onKeyDown" fixes); issues #4234, #3687, #3710, #4281; GitHub release 0.33.0 (the changelog CHANGELOG.md points to)

## Context

- The plugin used ZeroClipboard, a Flash-based library, to write to the clipboard, together with a hidden textarea and a context menu "copy and paste" item.
- Issue #4234 first planned to replace ZeroClipboard with the clipboard.js library.
- An update on the issue dated 2017-05-19 says: "We can prepare clipboard support by ourself. The one dependence less."
- Issues #3687, #3710, and #4281 are linked from #4234 as related reports.

## Decision

- Handsontable implements clipboard handling itself, with no third-party clipboard library and no Flash.
- The plugin is rewritten around an invisible textarea that holds the data, and the browser commands `document.execCommand('copy')`, `'cut'`, and `'paste'`.

## How it works (as built then)

- 5778344add removes the ZeroClipboard demo files and its configuration.
- a0cdcf5131 removes `contextMenuCopyPaste` and `copyPasteManager.js`. It adds `copyPaste/textarea.js` and `copyPaste/pasteEvent.js`.
- `textarea.js` is a singleton that creates the invisible textarea. The plugin sets its value, selects it, and calls `document.execCommand`. It listens for the `paste` and `input` events on that element.
- The plugin registers the `beforePaste` and `afterPaste` hooks and adds its items to the context menu through `afterContextMenuDefaultOptions`.
- Tests were rewritten in the same commit.
- Two hotfixes on 2017-07-10 trigger paste handling from the key-down event, shortly before the release.
- 0.33.0 (2017-07-11) lists it as breaking: "refactored the Copy/Paste plugin and removed the ZeroClipboard dependency".
- Inferred from the order of commits: the first commit is on the same day as the issue update, and the rewrite and its tests land eleven days later in a second commit.

## Alternatives considered

- Adopt clipboard.js. This was the original plan in #4234, then dropped in the 2017-05-19 update. The history gives only the quoted sentence as the reason.

## Consequences

- The `contextMenuCopyPaste` module is removed.
- Behavior depends on browser clipboard commands. Two paste hotfixes followed within days.

## Open questions / not recorded

- Browser support targets for `document.execCommand`.
- Why the first part of the rewrite was split into two commits.
