# 0050. Add touch and mobile support as separate editors, plugins, and a separate test runner

- Status: Accepted (reconstructed from history)
- Date: 2014-10-17
- Evidence:
  - 10be10dc99 (2014-10-17; touchstart and touchend wrappers, basics of `mobileTextEditor`)
  - 6f0345be45 (2014-10-22; first touch selection commit)
  - 13827e591a, d2080def46, caa14bc221, 5ae947c3fa, bad689fc34, ed66f5ec1f
  - c550ac5aab "Divided the SpecRunner into desktop and mobile part #PLY-59" (2014-12-03)
  - First contained in tag 0.12.1

## Context

Before October 2014 the library handled mouse events only.
Handsontable on tablets and phones needed selection by touch, an editor that works with an on-screen keyboard, and scrolling that does not fight the page.

## Decision

Add mobile support as new files, next to the desktop code, and test it with its own runner.
Do not rewrite the desktop editors.

## How it works (as built then)

- Files at tag 0.12.2: `src/editors/mobileTextEditor.js`, `src/plugins/touchScroll/touchScroll.js`, `src/plugins/multipleSelectionHandles/`, `src/css/mobile.handsontable.css`.
- Tests: `test/jasmine/MobileSpecRunner.html` and `MobileSpecHelper.js`, separate from the desktop runner.
- `touchScroll` sets `Handsontable.freezeOverlays` and adds a `hide-tween` class to the clone tables while a touch scroll is in progress.
- Selection handles live in their own plugin folder, `multipleSelectionHandles`.
- Touch selection started five days after the first commit (6f0345be45 on 2014-10-22).
- The `mobile.handsontable.css` stylesheet is separate from the main stylesheet.

## Alternatives considered

- Extend the desktop `textEditor` for touch. Not recorded as an option in the history. The mobile editor is a separate class.

## Consequences

- Two test runners, and two sets of editors to keep in step.
- The 2015 scroll rewrite (separate scroll containers) mentions "fixed iPad implementation" in a commit subject, so touch code was touched again at that time. Inferred from the subject only.

## Open questions / not recorded

- Which devices and browsers were the targets. Not recorded in the history.
- The ticket PLY-59 is not public. Not recorded.
