# 0047. Add context menu copy and paste through ZeroClipboard (Flash)

- Status: Accepted (reconstructed from history)
- Date: 2014-08-05
- Evidence:
  - a8c731c4c4 "ContextMenu Copy/Paste - WIP" (2014-08-05)
  - 112da9e31c, c3e6b4ac17 "#23 - Copy and Paste functionality added to the Context Menu as a plugin"
  - 34bc314f22 (2014-10-02; ZeroClipboard added to `bower.json`)
  - 750d4b40ec "Added error if flash plugin is not installed / enabled" (2014-10-02)
  - 348b87c5af (Flash mocked in PhantomJS), c09e42f093
  - Issue #23 (closed as fixed in 0.11.3; a user also asked for cut)

## Context

Browsers of the time gave scripts no way to write to the clipboard from a menu click.
Keyboard copy and paste already worked through a hidden textarea.
Issue #23 asked for the same actions in the context menu.

## Decision

Use ZeroClipboard, a Flash-based library, to power the Copy and Paste menu items.
Ship it as a part of the context menu plugin.

## How it works (as built then)

- The plugin file comment says: "Currently uses ZeroClipboard due to browser limitations."
- ZeroClipboard is a bower dependency (34bc314f22).
- If Flash is missing or disabled, the plugin raises an error (750d4b40ec).
- Tests mock the Flash object so they can run in PhantomJS (348b87c5af).

## Alternatives considered

- Issue #23 says the team wanted to avoid Flash and had found no other way at that time.
- No other alternative is named.

## Consequences

- The feature requires the Flash plugin in the user's browser.
- Cut was requested in the same issue. The history does not show a cut item in this period.
- At tag 0.20.2 the plugin is `src/plugins/contextMenuCopyPaste/contextMenuCopyPaste.js`. It still imports ZeroClipboard and keeps a setting for the path of the swf file.

## Open questions / not recorded

- Whether ZeroClipboard was removed after 0.20.2. Not recorded in this period.
- Which browsers were tested manually. Not recorded in the history.
