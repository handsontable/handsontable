import { test, expect, THEMES_TAG, MOTION_TAG } from '../fixtures/test';
import { DialogHideTransitionPage } from '../fixtures/pages/DialogHideTransitionPage';

/**
 * The dialog's hide with the animation on, through the loading overlay. A hide must end with the dialog
 * at `display: none`, whatever transition events the dialog saw before it, and whether its fade-out ends
 * or is canceled. A dialog left at `display: block` with opacity 0 is invisible and still takes every
 * click on the grid.
 */
test.describe('dialog hide with the animation', { tag: [THEMES_TAG, MOTION_TAG] }, () => {
  test('a hide in the same task as the show, after a `transitionstart` from the content, hides the dialog', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogHideTransitionPage(page, theme, bundle);

    await dialogPage.goto();
    await dialogPage.showStartTransitionInContentAndHide();

    await expect(dialogPage.dialog).toHaveCSS('display', 'none');
    expect((await dialogPage.dialogState()).loadingVisible).toBe(false);

    await dialogPage.cell(1, 1).click();

    await expect.poll(() => dialogPage.selected()).toEqual([[1, 1, 1, 1]]);
  });

  test('a hide after the fade-in fades the dialog out, then hides it', async({ page, theme, bundle }) => {
    const dialogPage = new DialogHideTransitionPage(page, theme, bundle);

    await dialogPage.goto();
    await dialogPage.showAndWaitForFadeIn();

    const rightAfterHide = await dialogPage.hideAndReadDialog();

    expect(rightAfterHide.display).toBe('block');
    expect(rightAfterHide.animations).toBeGreaterThan(0);

    await expect(dialogPage.dialog).toHaveCSS('display', 'none');
    expect((await dialogPage.dialogState()).loadingVisible).toBe(false);
  });

  test('a keyframe animation on the dialog does not keep it on screen after the hide', async({
    page, theme, bundle,
  }) => {
    const dialogPage = new DialogHideTransitionPage(page, theme, bundle);

    await dialogPage.goto();
    await dialogPage.showDialogWithEndlessAnimation();
    await dialogPage.hideDialog();

    await expect(dialogPage.dialog).toHaveCSS('display', 'none');

    await dialogPage.cell(1, 1).click();

    await expect.poll(() => dialogPage.selected()).toEqual([[1, 1, 1, 1]]);
  });

  test('a fade-out canceled by a hidden container still hides the dialog', async({ page, theme, bundle }) => {
    const dialogPage = new DialogHideTransitionPage(page, theme, bundle);

    await dialogPage.goto();
    await dialogPage.showAndWaitForFadeIn();

    expect(await dialogPage.hideAndHoldFadeOutHalfway()).toBeGreaterThan(0);

    await expect.poll(async() => (await dialogPage.dialogTransitionEvents()).transitionstart).toBeGreaterThan(0);

    await dialogPage.hideContainer();

    await expect.poll(async() => (await dialogPage.dialogTransitionEvents()).transitioncancel).toBeGreaterThan(0);

    await dialogPage.restoreContainer();

    await expect(dialogPage.dialog).toHaveCSS('display', 'none');
    expect((await dialogPage.dialogState()).loadingVisible).toBe(false);

    await dialogPage.cell(1, 1).click();

    await expect.poll(() => dialogPage.selected()).toEqual([[1, 1, 1, 1]]);
  });
});
