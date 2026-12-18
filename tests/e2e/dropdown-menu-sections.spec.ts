import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { DropdownMenuSectionsPage } from '../fixtures/pages/DropdownMenuSectionsPage';

/**
 * Column menu sections: entries of the `dropdownMenu` list with a `render` function. A section is a `fieldset`
 * named by its `legend`, drawn below the menu's items in the same popup and never inside `role="menu"`. Its
 * controls are Tab stops: Tab from the items enters the sections, Tab past the last control closes the menu and
 * moves the selection as Tab does in the grid, Shift+Tab before the first control returns to the item the keyboard
 * left, Escape closes the menu, and a key or a press in a section runs no menu command. The
 * fixture's list is a function, so the menu is built for the column it opens for.
 */
test.describe('column menu sections', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: DropdownMenuSectionsPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuSectionsPage(page, theme, bundle);
  });

  test('exposes the items as a named menu and the section as a named group in one named popup', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(1);

    const popup = page.getByRole('group', { name: 'Column menu', exact: true });

    await expect(popup).toBeVisible();
    await expect(popup.getByRole('menu', { name: 'Column actions', exact: true })).toBeVisible();
    await expect(grid.item('Insert column right')).toBeVisible();
    await expect(popup.getByRole('group', { name: 'Column note', exact: true })).toBeVisible();
    await expect(grid.noteField).toBeVisible();
    await expect(grid.saveButton).toBeVisible();
    // The section's controls are not inside the menu.
    await expect(grid.items.getByRole('textbox')).toHaveCount(0);
    await expect(grid.items.getByRole('button')).toHaveCount(0);
  });

  test('Tab walks from the highlighted item through the section and out of the menu', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');

    await expect(grid.noteField).toBeFocused();

    await page.keyboard.press('Tab');

    await expect(grid.saveButton).toBeFocused();

    // Tab can leave the menu: past the last control it closes, and the selection moves as Tab moves it in the grid.
    await page.keyboard.press('Tab');

    await expect(grid.popup).toBeHidden();
    await expect(grid.cell(0, 2)).toBeFocused();
    expect(await grid.isListening()).toBe(true);
    expect(await grid.sectionLog()).toEqual(['cleanup 1']);
    expect(await grid.countCols()).toBe(5);
  });

  test('Shift+Tab walks from the section back to the item the keyboard left', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(1);
    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.highlightedItem()).toBe('Insert column right');

    await page.keyboard.press('Tab');

    await expect(grid.noteField).toBeFocused();
    await expect.poll(() => grid.highlightedItem()).toBeNull();

    await page.keyboard.type('abc');

    await expect(grid.noteField).toHaveValue('abc');
    await expect(grid.cell(0, 1)).toHaveText('B1');

    await page.keyboard.press('Tab');

    await expect(grid.saveButton).toBeFocused();

    await page.keyboard.press('Shift+Tab');

    await expect(grid.noteField).toBeFocused();

    await page.keyboard.press('Shift+Tab');

    await expect.poll(() => grid.menu.hasFocus()).toBe(true);
    await expect.poll(() => grid.highlightedItem()).toBe('Insert column right');

    // Shift+Tab on an item enters the sections from their end.
    await page.keyboard.press('Shift+Tab');

    await expect(grid.saveButton).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');

    await expect.poll(() => grid.menu.hasFocus()).toBe(true);
    await expect.poll(() => grid.highlightedItem()).toBe('Insert column right');
    expect(await grid.countCols()).toBe(5);
  });

  test('Escape in the section closes the menu and returns the focus to the column', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(1);
    await page.keyboard.press('Tab');

    await expect(grid.noteField).toBeFocused();

    await page.keyboard.press('Escape');

    await expect(grid.popup).toBeHidden();
    await expect(grid.cell(0, 1)).toBeFocused();
    expect(await grid.isListening()).toBe(true);
    expect(await grid.sectionLog()).toEqual(['cleanup 1']);
  });

  test('Enter on the section button runs the section action, not the highlighted item', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(2);
    await page.keyboard.press('Tab');
    await page.keyboard.type('note');
    await page.keyboard.press('Enter');

    // Enter in the field runs nothing: the menu stays open and no column is inserted.
    await expect(grid.noteField).toBeFocused();
    expect(await grid.countCols()).toBe(5);

    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');

    await expect(grid.popup).toBeHidden();
    expect(await grid.sectionLog()).toEqual(['save 2 note', 'cleanup 2']);
    expect(await grid.countCols()).toBe(5);
  });

  test('pointer presses in the section run no menu command', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(1);
    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.highlightedItem()).toBe('Insert column right');

    await grid.noteField.click();
    await page.keyboard.type('xy');

    await expect(grid.noteField).toHaveValue('xy');
    await expect(grid.popup).toBeVisible();
    expect(await grid.countCols()).toBe(5);

    await grid.saveButton.click();

    await expect(grid.popup).toBeHidden();
    expect(await grid.sectionLog()).toEqual(['save 1 xy', 'cleanup 1']);
    expect(await grid.countCols()).toBe(5);
  });

  test('a menu opened with the header button takes presses in its section', async() => {
    await grid.goto();
    await grid.openWithPointer(3);
    await grid.noteField.fill('from pointer');
    await grid.saveButton.click();

    await expect(grid.popup).toBeHidden();
    expect(await grid.sectionLog()).toEqual(['save 3 from pointer', 'cleanup 3']);
  });

  test('moving the pointer from a submenu parent onto the section closes the submenu', async() => {
    await grid.goto();
    await grid.openWithKeyboard(1);

    const submenu = await grid.menu.hoverItem('Alignment');

    await grid.saveButton.hover();

    await submenu.expectClosed();
    await expect(grid.popup).toBeVisible();
  });

  test('a press on an item gives the keys back to the items after the keyboard was in the section', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(1);
    await grid.noteField.click();

    await expect(grid.noteField).toBeFocused();

    // A press on "Alignment" opens its submenu and gives it the keys, as Enter does, and keeps the menu open. The
    // keys are the items' again, not the section's: ArrowDown moves in the submenu, ArrowLeft returns to the item.
    await grid.item('Alignment').click();
    await page.keyboard.press('ArrowDown');

    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Left');

    await page.keyboard.press('ArrowLeft');

    await expect.poll(() => grid.highlightedItem()).toBe('Alignment');

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.highlightedItem()).toBe('Clear column');

    await page.keyboard.press('ArrowUp');

    await expect.poll(() => grid.highlightedItem()).toBe('Alignment');
  });

  test('leaves the section out for a column the list function skips it for, and keeps the plain menu', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(4);

    await expect(page.getByRole('menu', { name: 'Column menu', exact: true })).toBeVisible();
    await expect(grid.section).toHaveCount(0);
  });

  test('shows the section alone, with focus on its first control, when the menu lists no item', async({ page }) => {
    await grid.goto({ noItems: true });
    await grid.openWithKeyboard(1);

    await expect(grid.noteField).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);

    await page.keyboard.press('Tab');

    await expect(grid.saveButton).toBeFocused();

    // With no item to go back to, Shift+Tab before the first control goes to the last one.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');

    await expect(grid.saveButton).toBeFocused();

    await page.keyboard.press('Escape');

    await expect(grid.popup).toBeHidden();
    await expect(grid.cell(0, 1)).toBeFocused();
  });

  // The list of the items is `hidden`, and the menu stylesheet's `display: block` must not draw it back (an empty
  // box with the list's padding above the section).
  test('draws no list of items in a menu that lists no item', async() => {
    await grid.goto({ noItems: true });
    await grid.openWithKeyboard(1);

    const list = grid.popup.locator(':scope > .ht-menu__list');

    await expect(list).toHaveAttribute('hidden', '');
    expect(await list.evaluate(element => getComputedStyle(element).display)).toBe('none');
  });

  test('Tab past the last control closes a menu that lists no item', async({ page }) => {
    await grid.goto({ noItems: true });
    await grid.openWithKeyboard(1);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    await expect(grid.popup).toBeHidden();
    await expect(grid.cell(0, 2)).toBeFocused();
  });

  test('Tab reaches the section after the Filters panel, and Shift+Tab goes back through it', async({ page }) => {
    await grid.goto({ filters: true });
    await grid.openWithKeyboard(1);

    const popup = page.getByRole('group', { name: 'Column menu', exact: true });
    const cancel = popup.getByRole('button', { name: 'Cancel', exact: true });
    const ok = popup.getByRole('button', { name: 'OK', exact: true });

    // Tab walks the Filters controls first; the section's field follows the last of them.
    for (let step = 0; step < 12; step++) {
      await page.keyboard.press('Tab');

      if (await cancel.evaluate(element => element === element.ownerDocument.activeElement)) {
        break;
      }
    }

    await expect(cancel).toBeFocused();

    await page.keyboard.press('Tab');

    await expect(grid.noteField).toBeFocused();

    await page.keyboard.press('Tab');

    await expect(grid.saveButton).toBeFocused();

    await page.keyboard.press('Shift+Tab');

    await expect(grid.noteField).toBeFocused();

    await page.keyboard.press('Shift+Tab');

    await expect(cancel).toBeFocused();

    await page.keyboard.press('Shift+Tab');

    await expect(ok).toBeFocused();

    // The section takes the keyboard again on a press after the keyboard left it.
    await grid.noteField.click();
    await page.keyboard.press('Tab');

    await expect(grid.saveButton).toBeFocused();

    // The section is the last stop of the menu: a Tab past its last control leaves the menu.
    await page.keyboard.press('Tab');

    await expect(grid.popup).toBeHidden();
    expect(await grid.countCols()).toBe(5);
  });

  test('a press back in the section takes the keys again after a Filters control had them', async({ page }) => {
    await grid.goto({ filters: true });
    await grid.openWithKeyboard(1);
    await grid.noteField.click();
    // The search field of the Filters panel takes the focus and the panel's own Tab handling.
    await grid.filterPanel.searchValues('A');
    await grid.noteField.click();
    await page.keyboard.press('Tab');

    await expect(grid.saveButton).toBeFocused();
  });

  test('Shift+Tab still goes back to the Filters panel after the column menu was rebuilt by a settings update', async({ page }) => {
    await grid.goto({ filters: true });
    await grid.restateDropdownMenu();
    await grid.openWithKeyboard(1);
    await grid.noteField.click();
    await page.keyboard.press('Shift+Tab');

    await expect(page.getByRole('group', { name: 'Column menu', exact: true })
      .getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  });

  test('rules of the host page on `fieldset` and `legend` do not change a section', async({ page }) => {
    await grid.goto();
    await grid.openWithKeyboard(1);

    const title = grid.section.locator('legend');
    const readBoxes = () => grid.section.evaluate((section) => {
      const read = (element: Element) => {
        const style = getComputedStyle(element);
        const { width, height } = element.getBoundingClientRect();

        return [width, height, style.padding, style.margin, style.borderWidth, style.fontSize, style.letterSpacing];
      };

      return { section: read(section), title: read(section.querySelector('legend')!) };
    });
    const clean = await readBoxes();

    await expect(title).toHaveCSS('border-bottom-width', '0px');

    // Rules a CSS framework ships for the bare elements.
    await page.addStyleTag({
      content: `
        legend { border-bottom: 1px solid #e5e5e5; padding: 12px; margin: 3px 0 20px; font-size: 21px;
          letter-spacing: 2px; }
        fieldset { border: 2px solid #c0c0c0; padding: 12px; margin: 5px; }
        #host-legend-control { display: block; }
      `,
    });
    await page.evaluate(() => {
      const control = document.createElement('legend');

      control.id = 'host-legend-control';
      document.body.appendChild(control);
    });

    // The host rules do apply on this page: a `legend` outside the grid takes them.
    await expect(page.locator('#host-legend-control')).toHaveCSS('border-bottom-width', '1px');
    expect(await readBoxes()).toEqual(clean);
  });

  test('keeps the native group and its legend with ariaTags off', async({ page }) => {
    await grid.goto({ ariaTags: false });
    await grid.openWithKeyboard(1);

    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(grid.section).toBeVisible();
    await expect(grid.noteField).toBeVisible();

    await page.keyboard.press('Tab');

    await expect(grid.noteField).toBeFocused();

    await page.keyboard.press('Shift+Tab');

    // The items answer the keys again, and they cannot take the focus here: no control of the section keeps it.
    await expect(grid.saveButton).not.toBeFocused();
    await expect.poll(() => grid.highlightedItem()).toBe('Insert column left');

    await page.keyboard.press('Enter');

    await expect(grid.popup).toBeHidden();
    expect(await grid.countCols()).toBe(6);
    expect(await grid.sectionLog()).toEqual(['cleanup 1']);
  });
});
