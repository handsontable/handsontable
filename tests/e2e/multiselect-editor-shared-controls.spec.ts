import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { MultiSelectControlsPage } from '../fixtures/pages/MultiSelectControlsPage';

/**
 * The multi-select editor builds its search field and its options from the shared UI layer's controls.
 * The search field is a `searchbox` named by its hidden `label`, so the name holds with `ariaTags: false`
 * too, and Escape closes the editor without the field clearing itself first. Each option is a native
 * checkbox wrapped with its text in a `label`, so it is named by that text and a press on the text toggles
 * it once. An option that `maxSelections` blocks stays in the arrow path, says it is disabled, and does
 * not toggle. The classes, attributes and the search field id that applications select on stay.
 *
 * The fixture lists `Alpha`, `Alfa` and `Alto`, and seeds cell (0, 0) with `['Alpha']`.
 */
for (const rtl of [false, true]) {
  const direction = rtl ? 'rtl' : 'ltr';

  test.describe(`multi-select editor shared controls (${direction})`, { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
    test('names the search field by its label, with and without ariaTags', async({ page, theme, bundle }) => {
      for (const ariaTags of [true, false]) {
        const grid = new MultiSelectControlsPage(page, theme, bundle);

        await grid.goto({ rtl, ariaTags });
        await grid.openEditor();

        await expect(grid.search()).toBeFocused();
        await expect(grid.search()).toHaveAttribute('type', 'search');

        const hooks = await grid.legacyHooks();

        expect(hooks.searchHasAriaLabel).toBe(false);
        expect(hooks.labelFor).toBe(hooks.searchId);
      }
    });

    test('keeps the classes, attributes and search field id applications select on', async({ page, theme, bundle }) => {
      const grid = new MultiSelectControlsPage(page, theme, bundle);

      await grid.goto({ rtl });
      await grid.openEditor();

      expect(await grid.legacyHooks()).toEqual({
        searchInputs: 1,
        searchWrappers: 1,
        searchIcons: 1,
        searchHasAriaLabel: false,
        searchId: await grid.documentedSearchId(),
        labelFor: await grid.documentedSearchId(),
        options: [
          { value: 'Alpha', index: '0' },
          { value: 'Alfa', index: '1' },
          { value: 'Alto', index: '2' },
        ],
      });
      await expect(grid.optionRow('Alpha')).toHaveClass(/\bht-multi-select-editor-item-selected\b/);
      await expect(grid.optionRow('Alfa')).not.toHaveClass(/\bht-multi-select-editor-item-selected\b/);
    });

    test('keeps the room for the search icon that the shared search input keeps', async({ page, theme, bundle }) => {
      const grid = new MultiSelectControlsPage(page, theme, bundle);

      await grid.goto({ rtl });
      await grid.openEditor();

      const room = await grid.searchIconRoom();

      // The shared search input's own values: the icon at the theme's icon size, a quarter of it closer
      // to the edge than the padding, and the padding that makes room for it.
      expect(room.inputPadding).toBeGreaterThan(0);
      expect(room.iconSize).toBeGreaterThan(0);
      expect(room.iconWidth).toBe(room.iconSize);
      expect(room.paddingStart).toBe(room.inputPadding + room.iconSize);
      expect(room.paddingEnd).toBe(room.inputPadding);
      expect(room.iconFromStart).toBeCloseTo(room.inputPadding - room.iconSize / 4, 1);
    });

    test('closes on Escape without clearing the search field first', async({ page, theme, bundle }) => {
      const grid = new MultiSelectControlsPage(page, theme, bundle);

      await grid.goto({ rtl });
      await grid.openEditor();
      await grid.recordSearchEvents();

      await page.keyboard.type('p');
      await expect(grid.search()).toHaveValue('p');
      await page.keyboard.press('Escape');

      await expect.poll(() => grid.isEditorOpened()).toBe(false);
      // The typed character is the recorder's positive control; a native clear would add an empty value.
      expect(await grid.searchEvents()).toEqual(['input:p']);
      expect(await grid.cellValue()).toEqual(['Alpha']);
    });

    test('names each option by its text and moves through them with the arrow keys', async({ page, theme, bundle }) => {
      const grid = new MultiSelectControlsPage(page, theme, bundle);

      await grid.goto({ rtl });
      await grid.openEditor();

      await expect(grid.option('Alpha')).toBeChecked();
      await expect(grid.option('Alfa')).not.toBeChecked();
      await expect(grid.option('Alto')).not.toBeChecked();

      await page.keyboard.press('ArrowDown');
      await expect(grid.option('Alpha')).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(grid.option('Alfa')).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(grid.option('Alto')).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(grid.option('Alfa')).toBeFocused();
    });

    test('toggles an option once on Space and once on a press on its text', async({ page, theme, bundle }) => {
      const grid = new MultiSelectControlsPage(page, theme, bundle);

      await grid.goto({ rtl });
      await grid.openEditor();

      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(grid.option('Alfa')).toBeFocused();

      await page.keyboard.press('Space');
      await expect(grid.option('Alfa')).toBeChecked();
      await expect(grid.optionRow('Alfa')).toHaveClass(/\bht-multi-select-editor-item-selected\b/);
      await page.keyboard.press('Space');
      await expect(grid.option('Alfa')).not.toBeChecked();

      await grid.optionText('Alto').click();
      await expect(grid.option('Alto')).toBeChecked();
      await expect(grid.optionRow('Alto')).toHaveClass(/\bht-multi-select-editor-item-selected\b/);
      await grid.optionText('Alto').click();
      await expect(grid.option('Alto')).not.toBeChecked();
      await expect(grid.optionRow('Alto')).not.toHaveClass(/\bht-multi-select-editor-item-selected\b/);
    });

    test('draws a focus ring on the search field and the focused option in forced colors', async({ page, theme, bundle }) => {
      const grid = new MultiSelectControlsPage(page, theme, bundle);

      await grid.goto({ rtl });
      await grid.openEditor();
      await expect(grid.search()).toBeFocused();

      // Without forced colors neither draws an outline (the field's border and the option's row tint are
      // the focus marks): the positive control that each read below sees a ring the forced colors add.
      expect(await grid.focusRing()).toMatchObject({ element: 'search', outlineStyle: 'none', cursor: 'text' });
      await page.emulateMedia({ forcedColors: 'active' });
      expect(await grid.focusRing()).toMatchObject({ element: 'search', outlineStyle: 'solid' });

      await page.emulateMedia({ forcedColors: 'none' });
      await page.keyboard.press('ArrowDown');
      await expect(grid.option('Alpha')).toBeFocused();
      expect(await grid.focusRing()).toMatchObject({ element: 'option', outlineStyle: 'none' });
      await page.emulateMedia({ forcedColors: 'active' });
      expect(await grid.focusRing()).toMatchObject({ element: 'option', outlineStyle: 'solid' });
    });

    for (const ariaTags of [true, false]) {
      test(`keeps a blocked option focusable and unchanged (ariaTags: ${ariaTags})`, async({ page, theme, bundle }) => {
        const grid = new MultiSelectControlsPage(page, theme, bundle);

        await grid.goto({ rtl, ariaTags, maxSelections: true });
        await grid.openEditor();

        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await expect(grid.option('Alfa')).toBeFocused();
        await expect(grid.optionRow('Alfa')).toHaveClass(/\bht-multi-select-editor-item-disabled\b/);

        if (ariaTags) {
          await expect(grid.option('Alfa')).toHaveAttribute('aria-disabled', 'true');
          await expect(grid.option('Alfa')).toBeDisabled();
        } else {
          await expect(grid.option('Alfa')).not.toHaveAttribute('aria-disabled');
        }

        await page.keyboard.press('Space');
        await expect(grid.option('Alfa')).not.toBeChecked();
        // Playwright aims a press on a label at its control and waits for it to be enabled, which a blocked
        // option never is; a user can still press it.
        await grid.optionText('Alfa').click({ force: true });
        await expect(grid.option('Alfa')).not.toBeChecked();

        // The positive control: the checked option still toggles off, and the blocked one then toggles on.
        await grid.optionText('Alpha').click();
        await expect(grid.option('Alpha')).not.toBeChecked();
        await grid.optionText('Alfa').click();
        await expect(grid.option('Alfa')).toBeChecked();
      });
    }
  });
}
