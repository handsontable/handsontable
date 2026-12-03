import { test, expect, THEMES_TAG } from '../fixtures/test';
import { MultiselectOpenLeftPage } from '../fixtures/pages/MultiselectOpenLeftPage';

/**
 * The "No results found" text makes the multi-select list taller, and can make it wider, than the
 * search field alone. Both flips must count it: the vertical one when the editor opens by typing a
 * character that matches nothing, and the horizontal one when the text appears in a list that opened
 * without a flip. Otherwise the text runs past the viewport.
 *
 * Each case first measures the list on a grid with room to spare, then sizes the viewport (and, for
 * the horizontal case, the grid) so the search field fits on the side the list opened on and the
 * text does not. The cases then assert where the list ends up: inside the viewport.
 */
test.describe('multiselect "no results" placement', { tag: THEMES_TAG }, () => {
  let grid: MultiselectOpenLeftPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new MultiselectOpenLeftPage(page, theme, bundle);

    await grid.goto();
  });

  test('flips above the cell when the editor opens by typing a character that matches nothing', async({ page }) => {
    const row = 8;
    const viewport = page.viewportSize();

    if (!viewport) {
      throw new Error('the project sets no viewport');
    }

    await grid.rebuild({
      height: 'auto',
      data: Array.from({ length: row + 1 }, () => [[], 'B', []]),
    });

    // Measured with room below: the list as tall as it is with the text shown.
    await grid.openEditorAt(row, 0);
    await grid.searchForNothing('zzz');

    const roomy = await grid.noResultsGeometry(row, 0);
    const listHeight = roomy.dropdown.bottom - roomy.dropdown.top;

    await page.keyboard.press('Escape');
    await expect(grid.dropdown).toBeHidden();

    // Below the cell, room for the list without the text, and half the text short of the list with it.
    await page.setViewportSize({
      width: viewport.width,
      height: Math.floor(roomy.cell.bottom + listHeight - (roomy.noResultsHeight / 2)),
    });

    await grid.selectCell(row, 0);
    await page.keyboard.press('z');
    await expect(grid.noResults()).toBeVisible();

    const placed = await grid.noResultsGeometry(row, 0);

    // The room above is what the flip needs: more than the room below plus the cell.
    expect(placed.cell.top).toBeGreaterThan((placed.viewportHeight - placed.cell.bottom) +
      (placed.cell.bottom - placed.cell.top));
    expect(placed.dropdown.top).toBeGreaterThanOrEqual(0);
    expect(placed.dropdown.bottom).toBeLessThanOrEqual(placed.viewportHeight);
  });

  test('flips above the cell when the "no results" text appears in an open editor', async({ page }) => {
    const row = 8;
    const viewport = page.viewportSize();

    if (!viewport) {
      throw new Error('the project sets no viewport');
    }

    // An empty source opens with the search field alone, so the text is what makes the list taller.
    const settings = {
      height: 'auto',
      data: Array.from({ length: row + 1 }, () => [[], 'B', []]),
      columns: [
        { type: 'multiselect', source: [] },
        {},
        { type: 'multiselect', source: [] },
      ],
    };

    await grid.rebuild(settings);

    // Measured with room below: the list as tall as it is with the text shown.
    await grid.openEditorAt(row, 0);
    await grid.searchForNothing('zzz');

    const roomy = await grid.noResultsGeometry(row, 0);
    const listHeight = roomy.dropdown.bottom - roomy.dropdown.top;

    await page.keyboard.press('Escape');
    await expect(grid.dropdown).toBeHidden();

    // Below the cell, room for the search field alone, and half the text short of the list with it.
    await page.setViewportSize({
      width: viewport.width,
      height: Math.floor(roomy.cell.bottom + listHeight - (roomy.noResultsHeight / 2)),
    });

    await grid.openEditorAt(row, 0);
    await expect(grid.noResults()).toBeHidden();

    const opened = await grid.noResultsGeometry(row, 0);

    // The precondition: the editor opened below the cell, so only the text can make it flip.
    expect(opened.dropdown.top).toBeGreaterThanOrEqual(opened.cell.bottom - 1);

    await grid.searchForNothing('z');

    const placed = await grid.noResultsGeometry(row, 0);

    expect(placed.cell.top).toBeGreaterThan((placed.viewportHeight - placed.cell.bottom) +
      (placed.cell.bottom - placed.cell.top));
    expect(placed.dropdown.top).toBeGreaterThanOrEqual(0);
    expect(placed.dropdown.bottom).toBeLessThanOrEqual(placed.viewportHeight);
  });

  test('flips toward the inline start when the "no results" text makes the list too wide', async({ page }) => {
    const col = 2;
    const longPhrase = 'Nothing in this list matches the text you typed so far';
    const settings = {
      language: 'xx-XX',
      colWidths: [70, 70, 200],
      columns: [
        { type: 'multiselect', source: ['Ab', 'Cd'] },
        {},
        { type: 'multiselect', source: ['Ab', 'Cd'] },
      ],
    };

    await page.evaluate((phrase) => {
      const { languages } = (window as unknown as {
        Handsontable: { languages: {
          getLanguageDictionary(code: string): Record<string, unknown>;
          registerLanguageDictionary(dictionary: Record<string, unknown>): void;
        } };
      }).Handsontable;

      languages.registerLanguageDictionary({
        ...languages.getLanguageDictionary('en-US'),
        languageCode: 'xx-XX',
        'Editor:labels.multiSelectNoResults': phrase,
      });
    }, longPhrase);

    // Measured on a grid wide enough for both: the list as it opens, and with the text shown.
    await grid.rebuild({ ...settings, width: 1000 });
    await grid.openEditorAt(0, col);

    const opened = await grid.placement(0, col);
    const openedWidth = opened.dropdownRight - opened.dropdownLeft;

    await grid.searchForNothing('zzz');

    const roomy = await grid.noResultsGeometry(0, col);
    const textWidth = roomy.dropdown.right - roomy.dropdown.left;
    const cellStart = roomy.cell.left - roomy.grid.left;
    const cellEnd = roomy.cell.right - roomy.grid.left;

    await page.keyboard.press('Escape');
    await expect(grid.dropdown).toBeHidden();

    // After the cell's inline start, room for the list as it opens, not for the list with the text.
    const spaceInlineEnd = Math.round((openedWidth + textWidth) / 2);

    expect(textWidth - openedWidth).toBeGreaterThan(40);
    expect(cellEnd).toBeGreaterThan(spaceInlineEnd);

    await grid.rebuild({ ...settings, width: cellStart + spaceInlineEnd });

    const viewport = page.viewportSize();

    if (!viewport) {
      throw new Error('the project sets no viewport');
    }

    // The grid ends where the viewport does, so a list past the grid's inline end is past the viewport.
    const gridBox = await grid.grid.boundingBox();

    if (!gridBox) {
      throw new Error('the grid is not rendered');
    }

    await page.setViewportSize({ width: Math.ceil(gridBox.x + gridBox.width), height: viewport.height });

    await grid.openEditorAt(0, col);
    expect(await grid.isFlippedHorizontally()).toBe(false);

    await grid.searchForNothing('zzz');

    const placed = await grid.noResultsGeometry(0, col);

    expect(await grid.isFlippedHorizontally()).toBe(true);
    expect(placed.dropdown.left).toBeGreaterThanOrEqual(0);
    expect(placed.dropdown.right).toBeLessThanOrEqual(placed.viewportWidth);
  });
});
