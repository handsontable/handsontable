import { test, expect, THEMES_TAG } from '../fixtures/test';
import { ForcedColorsPage, type ForcedColorsIcons } from '../fixtures/pages/ForcedColorsPage';

/**
 * Forced colors (a Windows contrast theme) repaints every background with a system color and drops box
 * shadows. Two parts of the grid were built from exactly those: a mask icon is a masked
 * `background-color`, so the column menu button in a header showed nothing, and a menu or a list marked
 * its highlighted and hovered item with an inset box shadow or a background, so that item looked like
 * the others (WCAG 1.4.11, 1.4.1, 2.4.7).
 *
 * What is drawn is judged from captures. The computed style keeps the author's value in forced colors,
 * so it reads the same with the defect and without it. The system colors are read from the page,
 * because each browser resolves them to its own values.
 */
test.describe('forced colors', { tag: THEMES_TAG }, () => {
  let grid: ForcedColorsPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ForcedColorsPage(page, theme, bundle);
  });

  test('draw the column menu button icon in a header', async() => {
    await grid.goto();

    const button = grid.headerMenuButton(0);

    await expect(button).toBeVisible();
    expect(await grid.drawsPart(grid.headerMenuIcon(0)), 'the icon changes what the button looks like').toBe(true);
  });

  test('draw a pager button icon in the button color, and in the disabled color when disabled', async() => {
    await grid.goto();

    // Page 1: first and previous are disabled, next and last are not.
    const first = grid.pagerButton('first');
    const next = grid.pagerButton('next');

    await expect(first).toBeDisabled();
    await expect(next).toBeEnabled();

    expect(await grid.drawsPart(grid.pagerIcon('first')), 'the disabled button draws its icon').toBe(true);
    expect(await grid.drawsPart(grid.pagerIcon('next')), 'the enabled button draws its icon').toBe(true);

    const grayText = await grid.systemColor('GrayText');

    expect(grayText).not.toBe(await grid.systemColor('CanvasText'));
    await expect(grid.partElement(grid.pagerIcon('first'))).toHaveCSS('color', grayText);
    await expect(grid.partElement(grid.pagerIcon('next'))).toHaveCSS('color', await grid.systemColor('ButtonText'));
  });

  test('mark the menu item the arrow keys move to', async() => {
    await grid.goto();
    await grid.openContextMenu(1, 1);

    const items = grid.contextMenuItems;
    // The item ArrowDown lands on: the one after the highlighted item, or the first when the menu
    // opened with none highlighted.
    const highlightedIndex = await grid.highlightedContextMenuIndex();
    const target = items.nth(highlightedIndex + 1);

    await expect(target).not.toHaveClass(/\bcurrent\b/);

    const atRest = await target.screenshot();

    await grid.page.keyboard.press('ArrowDown');
    await expect(target).toHaveClass(/\bcurrent\b/);

    expect(await grid.looksDifferent(await target.screenshot(), atRest),
      'the highlighted item looks different from the item at rest').toBe(true);
    // The mark is an outline, which forced colors keeps, in the system highlight color.
    await expect(target).toHaveCSS('outline-style', 'solid');
    await expect(target).toHaveCSS('outline-width', '2px');
    await expect(target).toHaveCSS('outline-offset', '-2px');
    expect(await grid.outlineColor(target)).toBe(await grid.systemColor('Highlight'));
  });

  test('mark the menu item under the pointer', async() => {
    await grid.goto();
    await grid.openContextMenu(1, 1);

    // An item with a submenu: hovering it opens the submenu and leaves the item without the
    // highlight class, so only the hover rule can mark it. Hovering a plain item moves the highlight
    // to it, which the arrow-key test covers.
    const target = grid.contextMenuSubmenuItems.first();

    await expect(target).not.toHaveClass(/\bcurrent\b/);

    const atRest = await target.screenshot();

    await target.hover();
    await expect(target).toHaveAttribute('aria-expanded', 'true');
    await expect(target).not.toHaveClass(/\bcurrent\b/);

    // The capture alone is not enough here: the submenu arrow changes when the submenu opens. The
    // outline, which forced colors keeps, is what marks the item.
    expect(await grid.looksDifferent(await target.screenshot(), atRest), 'the item under the pointer looks different')
      .toBe(true);
    await expect(target).toHaveCSS('outline-style', 'solid');
    expect(await grid.outlineColor(target)).toBe(await grid.systemColor('Highlight'));
  });

  test('mark the highlighted row of the dropdown editor list', async() => {
    await grid.goto();
    await grid.openDropdownEditor(0);

    const [, label] = await grid.list.optionLabels();

    expect(await grid.list.highlightedOption()).not.toBe(label);

    const atRest = await grid.list.optionScreenshot(label);

    await grid.page.keyboard.press('ArrowDown');
    await expect.poll(() => grid.list.highlightedOption()).toBe(label);

    expect(await grid.looksDifferent(await grid.list.optionScreenshot(label), atRest),
      'the highlighted row looks different from the row at rest').toBe(true);
    expect(await grid.highlightedOptionOutlineColor()).toBe(await grid.systemColor('Highlight'));
  });

  test('mark the highlighted row of the all-sheets menu', async() => {
    await grid.goto();
    await grid.openAllSheetsMenu();

    const target = grid.allSheetsMenuItems.nth(1);

    await expect(target).not.toHaveClass(/\bcurrent\b/);

    const atRest = await target.screenshot();

    await grid.page.keyboard.press('ArrowDown');
    await grid.page.keyboard.press('ArrowDown');
    await expect(target).toHaveClass(/\bcurrent\b/);

    expect(await grid.looksDifferent(await target.screenshot(), atRest),
      'the highlighted row looks different from the row at rest').toBe(true);
    expect(await grid.outlineColor(target)).toBe(await grid.systemColor('Highlight'));
  });

  for (const icons of ['mask', 'external'] as ForcedColorsIcons[]) {
    test(`draw the mark of a checked checkbox, and none on an unchecked one (${icons} icons)`, async() => {
      await grid.goto(icons);

      const cell = grid.cell(0, 1);
      const mark = grid.checkboxMark(0);

      await expect(grid.partElement(mark)).toHaveCount(1);

      // Unchecked: the mark is in the DOM, and the themes hide it with a transparent color only.
      await grid.setDataAt(0, 1, false);
      await expect(grid.checkbox(0)).not.toBeChecked();

      const unchecked = await cell.screenshot();

      expect(await grid.drawsPart(mark), 'an unchecked box shows no mark').toBe(false);

      // Checked: the mark is drawn.
      await grid.setDataAt(0, 1, true);
      await expect(grid.checkbox(0)).toBeChecked();
      await expect(grid.partElement(mark)).toHaveCSS('visibility', 'visible');

      expect(await grid.drawsPart(mark), 'a checked box shows its mark').toBe(true);
      expect(await grid.looksDifferent(await cell.screenshot(), unchecked),
        'a checked box looks different from an unchecked one').toBe(true);
    });

    test(`draw the mark of the checked radio button only (${icons} icons)`, async() => {
      await grid.goto(icons);
      await grid.openFiltersWithCondition();

      const [and, or] = [grid.operatorRadios.nth(0), grid.operatorRadios.nth(1)];

      await expect(and).toBeChecked();
      await expect(or).not.toBeChecked();

      expect(await grid.drawsPart(grid.operatorMark(true)), 'the checked radio button shows its mark').toBe(true);
      expect(await grid.drawsPart(grid.operatorMark(false)), 'the unchecked radio button shows no mark').toBe(false);
    });

    test(`draw the mark of a mixed header checkbox (${icons} icons)`, async() => {
      await grid.goto(icons);

      // Half the rows are checked, so the header checkbox is neither checked nor unchecked. The rule
      // that hides an unchecked mark must leave this one drawn.
      await expect(grid.headerCheckbox).not.toBeChecked();
      expect(await grid.headerCheckbox.evaluate(input => (input as HTMLInputElement).indeterminate),
        'the header checkbox is mixed').toBe(true);
      await expect(grid.partElement(grid.headerCheckboxMark)).toHaveCSS('visibility', 'visible');

      expect(await grid.drawsPart(grid.headerCheckboxMark), 'a mixed header checkbox shows its mark').toBe(true);
    });
  }
});
