import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import { ValidationPopupMatchPage } from '../fixtures/pages/ValidationPopupMatchPage';

/**
 * The validator error popup (`validationMessages`) draws what the Formula Builder error popup draws:
 * the same fonts, sizes, weights, line heights, colors, padding, borders, radius, shadow, and the same
 * space between the title and the message. The inline padding is compared as where the text lands
 * (`insets`), because the validator popup keeps its inline-end padding on the title and the message, so the
 * message's scrollbar sits at the popup's edge. Both popups open on one page, in each theme, and every
 * property is compared, so the two cannot drift apart.
 */
test.describe('validator error popup matches the formula error popup', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  test('draws the box, the title, and the message with the formula error popup styles', async({ page, theme, bundle }) => {
    const grid = new ValidationPopupMatchPage(page, theme, bundle);

    await grid.goto();

    await grid.openFormulaErrorPopup();
    const formulaPopup = await grid.formulaErrorPopupStyles();

    await grid.openValidationPopup();
    const validationPopup = await grid.validationPopupStyles();

    expect(validationPopup.box).toEqual(formulaPopup.box);
    expect(validationPopup.title).toEqual(formulaPopup.title);
    expect(validationPopup.message).toEqual(formulaPopup.message);
    expect(validationPopup.titleToMessage).toBeCloseTo(formulaPopup.titleToMessage, 0);
    expect(validationPopup.insets).toEqual(formulaPopup.insets);
  });
});
