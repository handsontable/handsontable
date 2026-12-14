// leg-declarations: ignore computed-style -- the spec never calls the page objects' geometry reads, only focus and hook logs
// leg-declarations: ignore css-token -- the spec never calls the page objects' geometry reads, only focus and hook logs
// leg-declarations: ignore hit-test -- the spec never calls the page objects' geometry reads, only focus and hook logs
import { type Page } from '@playwright/test';
import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { DialogStatesPage } from '../fixtures/pages/DialogStatesPage';
import { LoadingStatesPage } from '../fixtures/pages/LoadingStatesPage';

/**
 * An open modal dialog keeps Tab and Shift+Tab inside it (WCAG 2.4.3, DEV-4009): a press that would leave the
 * dialog wraps to its other end, a press from a non-focusable spot inside it goes to the end the key points at,
 * and a closable dialog with no tab stop keeps the focus on itself. A dialog that offers the keyboard no exit
 * (not closable and no button that acts: the loading screen, a dialog holding only an input, an alert with no
 * callback) lets the focus leave, or it would trap it (WCAG 2.1.2). The dialog counts its stops in the
 * browser's order: positive tabindex first, the inputs of an open shadow root after their host, an editing
 * host, one radio per group. The containment holds only while the dialog holds
 * the keyboard: a page element the user clicked Tabs on natively, and Tab from the page still enters the
 * dialog at its first stop.
 *
 * Safari skips buttons on Tab unless the user turned that on (DEV-1118), and Playwright's WebKit does the same on
 * macOS (on the Linux runner it stops on buttons), so the steps that rely on the browser's own move between two buttons leave WebKit out; the wraps are
 * programmatic and run on every engine.
 */

/**
 * Waits two animation frames, so a focus move queued by the last key press has landed.
 *
 * @param {Page} page The page.
 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test.describe('dialog Tab containment', { tag: CROSS_BROWSER_TAG }, () => {
  test('Tab and Shift+Tab wrap between the two buttons of a confirm dialog', async({ page, theme, bundle }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const cancel = dialogPage.button('Cancel');
    const ok = dialogPage.button('OK');

    await dialogPage.goto();
    await dialogPage.showConfirm();
    // A click on the title gives the grid the keyboard without pressing a button; Shift+Tab from there goes
    // to the last stop.
    await dialogPage.title.click();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');
    await page.keyboard.press('Shift+Tab');
    await expect(ok).toBeFocused();

    // OK is the last stop, so Tab wraps to Cancel, and Cancel is the first, so Shift+Tab wraps to OK.
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(ok).toBeFocused();
    await settle(page);
    await expect(ok).toBeFocused();
    await expect(dialogPage.inputAfter).not.toBeFocused();
    await expect(dialogPage.inputBefore).not.toBeFocused();
  });

  test('a dialog holding two inputs wraps between them, and each press runs its hook once', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const input1 = dialogPage.dialogControl('dialog-input-1');
    const input2 = dialogPage.dialogControl('dialog-input-2');

    await dialogPage.goto();
    await dialogPage.showControls([
      { tag: 'input', testId: 'dialog-input-1' },
      { tag: 'input', testId: 'dialog-input-2' },
    ], { closable: true });
    await input2.click();
    await expect(input2).toBeFocused();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');
    await dialogPage.recordFocusHooks();

    await page.keyboard.press('Tab');
    await expect(input1).toBeFocused();
    await expect.poll(() => dialogPage.focusHookLog()).toEqual(['next:dialog-input-1:0 args']);

    await page.keyboard.press('Shift+Tab');
    await expect(input2).toBeFocused();
    await expect.poll(() => dialogPage.focusHookLog()).toEqual([
      'next:dialog-input-1:0 args',
      'previous:dialog-input-2:0 args',
    ]);

    expect(await dialogPage.settledFocusHookLog()).toEqual([
      'next:dialog-input-1:0 args',
      'previous:dialog-input-2:0 args',
    ]);
  });

  test('the loading screen, with nothing to focus and no Escape exit, lets Shift+Tab leave it', async({
    page, theme, bundle,
  }) => {
    const loadingPage = new LoadingStatesPage(page, theme, bundle);

    await loadingPage.goto();

    await page.keyboard.press('Tab');
    await expect(loadingPage.inputBefore).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(loadingPage.overlay).toBeFocused();
    expect(await loadingPage.activeShortcutContext()).toBe('plugin:dialog');

    // Holding the focus here would trap the keyboard away from the whole page (WCAG 2.1.2), so the press
    // stays native and leaves the overlay.
    await page.keyboard.press('Shift+Tab');
    await expect(loadingPage.inputBefore).toBeFocused();
  });

  test('a closable dialog with nothing to focus keeps the focus on itself, and Escape is its exit', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto();
    await dialogPage.showControls([], { closable: true });
    await dialogPage.dialog.click();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);

    await page.keyboard.press('Tab');
    await expect(dialogPage.dialog).toBeFocused();
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);

    await page.keyboard.press('Shift+Tab');
    await expect(dialogPage.dialog).toBeFocused();
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
    await expect(dialogPage.inputBefore).not.toBeFocused();
    await expect(dialogPage.inputAfter).not.toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialogPage.dialog).toBeHidden();
  });

  test('Tab after a click on the dialog title goes to the first tab stop', async({ page, theme, bundle }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto({ template: 'confirm' });
    await dialogPage.title.click();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');

    await page.keyboard.press('Tab');
    await expect(dialogPage.button('Cancel')).toBeFocused();
  });

  test('Tab from a page input the user clicked while the dialog is open moves natively', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto({ template: 'confirm' });
    await dialogPage.title.click();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');

    await dialogPage.inputAfter.click();
    await expect(dialogPage.inputAfter).toBeFocused();

    // The input is the page's last element, so the browser moves past it (Chromium and WebKit leave the
    // document, headless Firefox keeps the focus there), never into the dialog.
    await page.keyboard.press('Tab');
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(false);
  });

  test('Tab from the page still enters the dialog at its first stop', async({ page, theme, bundle }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto({ focus: true });
    await dialogPage.showControls([
      { tag: 'input', testId: 'dialog-input-1' },
      { tag: 'input', testId: 'dialog-input-2' },
    ]);

    await page.keyboard.press('Tab');
    await expect(dialogPage.inputBefore).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialogPage.dialogControl('dialog-input-1')).toBeFocused();
    expect(await dialogPage.activeShortcutContext()).toBe('plugin:dialog');
  });

  test('a widget that answers Tab itself keeps its press, and the dialog does not wrap', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const textarea = dialogPage.dialogControl('dialog-textarea');

    await dialogPage.goto();
    await dialogPage.showControls([
      { tag: 'input', testId: 'dialog-input-1' },
      { tag: 'tab-textarea', testId: 'dialog-textarea' },
    ], { closable: true });
    await textarea.click();
    await expect(textarea).toBeFocused();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');

    // The textarea is the last stop, so without its own handler Tab would wrap to the input.
    await page.keyboard.press('Tab');
    await expect.poll(() => dialogPage.controlValue('dialog-textarea')).toBe('\t');
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
    await expect(textarea).toBeFocused();
  });

  test('a closable text-only dialog opened from a page button keeps the focus on itself', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto();

    const opener = await dialogPage.addDialogOpener('closable-text');

    await dialogPage.cell(1, 1).click();
    await opener.click();
    await expect(dialogPage.dialog).toHaveClass(/\bht-dialog--show\b/);
    await expect(dialogPage.dialog).toBeFocused();
    // The opening click ends outside the grid, after its handler moved the focus into the dialog; the grid
    // must keep listening, or the dialog's keys never run.
    await expect.poll(() => dialogPage.isListening()).toBe(true);

    await page.keyboard.press('Tab');
    await expect(dialogPage.dialog).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dialogPage.dialog).toBeFocused();
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
    expect(await dialogPage.isListening()).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialogPage.dialog).toBeHidden();
  });

  test('a native Tab that would leave the dialog past a button the engine skips is put back inside', async({
    page, theme, bundle, browserName,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const input = dialogPage.dialogControl('dialog-input-1');
    const button = dialogPage.dialogControl('dialog-button');

    await dialogPage.goto();
    await dialogPage.showControls([
      { tag: 'input', testId: 'dialog-input-1' },
      { tag: 'button', testId: 'dialog-button' },
    ]);
    await input.click();
    await expect(input).toBeFocused();

    // The input is not the last stop the dialog counts, so the press is native. Chromium, Firefox and Linux
    // WebKit move to the button. WebKit on macOS skips buttons (DEV-1118), so its move leaves the dialog, and
    // the safety net puts the focus back on the first stop, the input.
    const skipsButtons = browserName === 'webkit' && process.platform === 'darwin';

    await page.keyboard.press('Tab');
    await expect(skipsButtons ? input : button).toBeFocused();
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');
  });

  test('a dialog holding only an input, with no Escape exit, lets Tab leave it', async({ page, theme, bundle }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const input = dialogPage.dialogControl('dialog-input-1');

    await dialogPage.goto();
    await dialogPage.showControls([{ tag: 'input', testId: 'dialog-input-1' }]);
    await input.click();
    await expect(input).toBeFocused();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');

    // An input does not close the dialog, so holding Tab here would trap the keyboard (WCAG 2.1.2).
    await page.keyboard.press('Tab');
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(false);
  });

  test('an alert whose OK button has no callback lets Tab leave it', async({ page, theme, bundle }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto();
    await dialogPage.showAlertWithoutCallback();
    await expect(dialogPage.button('OK')).toBeFocused();

    // OK does nothing when pressed and Escape is off, so the dialog offers no way out and Tab stays native.
    await page.keyboard.press('Tab');
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(false);
  });

  test('Tab between the inputs of a web component stays native, and from its last input it wraps', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto();
    await dialogPage.showControls([
      { tag: 'input', testId: 'dialog-input-1' },
      { tag: 'shadow-inputs', testId: 'dialog-shadow' },
    ], { closable: true });
    await dialogPage.dialogControl('dialog-shadow-1').click();
    await expect.poll(() => dialogPage.deepFocusedTestId()).toBe('dialog-shadow-1');
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');
    await dialogPage.recordFocusHooks();

    await page.keyboard.press('Tab');
    await expect.poll(() => dialogPage.deepFocusedTestId()).toBe('dialog-shadow-2');
    await expect.poll(() => dialogPage.focusHookLog()).toEqual(['next:dialog-shadow:0 args']);

    // The second input of the shadow root is the dialog's last stop, so Tab wraps to the first one.
    await page.keyboard.press('Tab');
    await expect(dialogPage.dialogControl('dialog-input-1')).toBeFocused();
    // The hook runs on a timer after the press and records the focus at that moment, so the next press waits
    // for it: pressed earlier, it moves the focus first and the entry names the wrong element.
    await expect.poll(() => dialogPage.focusHookLog()).toEqual([
      'next:dialog-shadow:0 args',
      'next:dialog-input-1:0 args',
    ]);
    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => dialogPage.deepFocusedTestId()).toBe('dialog-shadow-2');
    expect(await dialogPage.settledFocusHookLog()).toEqual([
      'next:dialog-shadow:0 args',
      'next:dialog-input-1:0 args',
      'previous:dialog-shadow:0 args',
    ]);
  });

  test('an editable region at the end of the dialog is a stop Tab reaches and wraps from', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const input = dialogPage.dialogControl('dialog-input-1');
    const editable = dialogPage.dialogControl('dialog-editable');

    await dialogPage.goto();
    await dialogPage.showControls([
      { tag: 'input', testId: 'dialog-input-1' },
      { tag: 'editable', testId: 'dialog-editable' },
    ], { closable: true });
    await input.click();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');

    await page.keyboard.press('Tab');
    await expect(editable).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(editable).toBeFocused();
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
  });

  test('a scroll box the engine does not focus is passed over, so Tab still moves and stays inside', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const scrollBox = dialogPage.dialogControl('dialog-scroll-box');
    const input = dialogPage.dialogControl('dialog-input-1');

    await dialogPage.goto();
    await dialogPage.showControls([
      { tag: 'scroll-box', testId: 'dialog-scroll-box' },
      { tag: 'input', testId: 'dialog-input-1' },
    ], { closable: true });

    // Chromium and Firefox focus a scroll box with nothing focusable inside; WebKit ignores `focus()` on it.
    // The engine is asked, so the spec holds on whichever way a WebKit build answers.
    const takesFocus = await scrollBox.evaluate((element: HTMLElement) => {
      element.focus();

      const took = document.activeElement === element;

      element.blur();

      return took;
    });
    const firstStop = takesFocus ? scrollBox : input;

    // From the dialog box itself, Tab goes to the first stop the engine can focus. Before the check, WebKit
    // kept the focus on the dialog box: the wrap targeted the scroll box and nothing moved.
    await input.click();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');
    await dialogPage.dialog.focus();
    await expect(dialogPage.dialog).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(firstStop).toBeFocused();

    // The input is the last stop, so Tab from it wraps to the first one the engine can focus (the input
    // itself where the scroll box does not take the focus), and Shift+Tab from the first one wraps back.
    await input.focus();
    await page.keyboard.press('Tab');
    await expect(firstStop).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(input).toBeFocused();
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);

    // Shift+Tab from the dialog box goes to the last stop on every engine.
    await dialogPage.dialog.focus();
    await expect(dialogPage.dialog).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(input).toBeFocused();
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
  });

  test('a positive tabindex comes first, and every press follows that order inside the dialog', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const plain = dialogPage.dialogControl('dialog-input-plain');
    const first = dialogPage.dialogControl('dialog-input-first');

    await dialogPage.goto();
    await dialogPage.recordPageFocus();
    await dialogPage.showControls([
      { tag: 'input', testId: 'dialog-input-plain' },
      { tag: 'input', testId: 'dialog-input-first', tabindex: 1 },
    ], { closable: true });
    await first.click();
    await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');

    for (let round = 0; round < 2; round += 1) {
      await page.keyboard.press('Tab');
      await expect(plain).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(first).toBeFocused();
    }

    await page.keyboard.press('Shift+Tab');
    await expect(plain).toBeFocused();
    expect(await dialogPage.settledPageFocusLog()).toEqual([]);
  });
});

/**
 * A click is judged by where its own handler moved the focus (DEV-4009): a page button whose handler hands the
 * keyboard to the grid keeps it there, and a click that moved no focus leaves the grid as before.
 */
test.describe('page buttons and the grid keyboard', { tag: CROSS_BROWSER_TAG }, () => {
  test('a page button whose handler selects a cell leaves the grid listening, so the arrow keys move', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto();

    const button = await dialogPage.addPageButton('select-cell');

    await dialogPage.cell(1, 1).click();
    await button.click();
    await expect.poll(() => dialogPage.selected()).toEqual([[2, 2, 2, 2]]);
    await expect.poll(() => dialogPage.isListening()).toBe(true);

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => dialogPage.selected()).toEqual([[3, 2, 3, 2]]);
  });

  test('a page button that keeps the focus where it was and does nothing unlistens the grid', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);

    await dialogPage.goto();

    const button = await dialogPage.addPageButton('keep-focus');

    await dialogPage.cell(1, 1).click();
    await expect.poll(() => dialogPage.isListening()).toBe(true);
    await button.click();

    // The click moved no focus, so it is judged by its target, outside the grid, as before DEV-4009.
    await expect.poll(() => dialogPage.isListening()).toBe(false);
  });
});

/**
 * Cases that rely on a native move only some engines make: the move from Cancel to OK, which does not exist
 * where Tab skips buttons (DEV-1118), and the move between radios of one group, which visits the checked one
 * only. They run on the Chromium legs; the wraps alone run on every engine above.
 */
test.describe('dialog Tab containment around native moves', () => {
  test('a confirm dialog cycles OK, Cancel, OK, Cancel and never reaches the page inputs', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const cancel = dialogPage.button('Cancel');
    const ok = dialogPage.button('OK');

    await dialogPage.goto();
    await dialogPage.showConfirm();
    await dialogPage.title.click();
    await page.keyboard.press('Shift+Tab');
    await expect(ok).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(ok).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(cancel).toBeFocused();
    await settle(page);
    await expect(cancel).toBeFocused();
    await expect(dialogPage.inputAfter).not.toBeFocused();
    await expect(dialogPage.inputBefore).not.toBeFocused();
  });

  test('a confirm dialog opened from a page button cycles inside and the grid keeps listening', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const cancel = dialogPage.button('Cancel');
    const ok = dialogPage.button('OK');

    await dialogPage.goto();

    const opener = await dialogPage.addDialogOpener('confirm');

    await dialogPage.cell(1, 1).click();
    await opener.click();
    await expect(cancel).toBeFocused();
    await expect.poll(() => dialogPage.isListening()).toBe(true);

    await page.keyboard.press('Tab');
    await expect(ok).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(ok).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(cancel).toBeFocused();
    expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
    expect(await dialogPage.isListening()).toBe(true);
    await expect(dialogPage.inputBefore).not.toBeFocused();
    await expect(dialogPage.inputAfter).not.toBeFocused();
  });

  test('a trailing radio group wraps from its checked radio without the focus touching the page', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const button = dialogPage.dialogControl('dialog-button');
    const radioA = dialogPage.dialogControl('dialog-radio-a');

    await dialogPage.goto();
    await dialogPage.recordPageFocus();
    // The browser visits one radio of a group, the checked one, so Tab from it would leave the dialog: the
    // dialog counts that radio as its last stop and wraps.
    await dialogPage.showControls([
      { tag: 'button', testId: 'dialog-button' },
      { tag: 'radio', testId: 'dialog-radio-a' },
      { tag: 'radio', testId: 'dialog-radio-b' },
    ]);
    await radioA.click();
    await expect(radioA).toBeFocused();

    for (let round = 0; round < 3; round += 1) {
      await page.keyboard.press('Tab');
      await expect(button).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(radioA).toBeFocused();
      expect(await dialogPage.isListening()).toBe(true);
    }

    await page.keyboard.press('Shift+Tab');
    await expect(button).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(radioA).toBeFocused();
    expect(await dialogPage.settledPageFocusLog()).toEqual([]);
  });

  test('the safety net keeps the grid listening, so every later press stays inside the dialog', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogStatesPage(page, theme, bundle);
    const input = dialogPage.dialogControl('dialog-input-1');

    await dialogPage.goto();
    // A slot puts the component's own child before its inner input, while the dialog counts the inner input
    // first: from the inner input, which the dialog counts as a middle stop, the browser's move leaves the
    // dialog, and the safety net puts the focus back on the first stop.
    await dialogPage.showControls([
      { tag: 'input', testId: 'dialog-input-1' },
      { tag: 'slotted-shadow', testId: 'dialog-slotted' },
    ], { closable: true });

    for (let round = 0; round < 3; round += 1) {
      await dialogPage.dialogControl('dialog-slotted-inner').click();
      await expect.poll(() => dialogPage.deepFocusedTestId()).toBe('dialog-slotted-inner');
      await expect.poll(() => dialogPage.activeShortcutContext()).toBe('plugin:dialog');
      await page.keyboard.press('Tab');
      await expect(input).toBeFocused();
      expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
      expect(await dialogPage.isListening()).toBe(true);
      await page.keyboard.press('Tab');
      // The browser visits the slotted input next, inside the dialog.
      await expect.poll(() => dialogPage.deepFocusedTestId()).toBe('dialog-slotted-light');
      expect(await dialogPage.settledFocusIsInsideDialog()).toBe(true);
    }

    await expect(dialogPage.inputAfter).not.toBeFocused();
  });
});
