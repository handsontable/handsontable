import { test, expect, THEMES_TAG } from '../fixtures/test';
import { MultiselectScrollRoundTripPage } from '../fixtures/pages/MultiselectScrollRoundTripPage';

/**
 * A multi-select editor whose cell scrolls out of the rendered range has no element to place its list
 * at, so the list hides. It used to hide by closing the editor while the edit stayed alive, so the list
 * never came back and the cell was left half open. Now it returns on the scroll back: open, usable, and
 * with the focus where it was. A list hidden for a scroll does not return once the edit has ended.
 *
 * The scroll-out step waits until the edited cell has left the rendered range, so a grid tall enough
 * to keep it rendered fails there instead of passing without a hide.
 */
for (const dir of ['ltr', 'rtl'] as const) {
  test.describe(`multi-select list scroll round trip (${dir})`, { tag: THEMES_TAG }, () => {
    let grid: MultiselectScrollRoundTripPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new MultiselectScrollRoundTripPage(page, theme, bundle);
      await grid.goto(dir);
    });

    test('returns with the focus in its search field', async({ page }) => {
      await grid.openEditorAt(2, 1);
      await expect(grid.searchInput()).toBeFocused();
      await page.keyboard.type('Br');
      await expect(grid.optionCheckbox('Alpha')).toBeHidden();

      await grid.scrollToBottom();
      await expect(grid.dropdown).toBeHidden();
      expect(await grid.editorStatus()).toEqual({ state: 'STATE_EDITING', opened: false });

      await grid.scrollToTop();
      await expect(grid.dropdown).toBeVisible();
      expect(await grid.editorStatus()).toEqual({ state: 'STATE_EDITING', opened: true });
      await expect(grid.searchInput()).toBeFocused();

      // The search text and its filter stay, and the list is still usable: a check writes the cell.
      await expect(grid.searchInput()).toHaveValue('Br');
      await expect(grid.optionCheckbox('Alpha')).toBeHidden();
      await grid.optionCheckbox('Bravo').check();
      await expect.poll(() => grid.cellValue(2, 1)).toEqual(['Bravo']);
    });

    test('returns with the focus on its option without a search field', async() => {
      await grid.openEditorAt(2, 2);

      const focused = grid.optionCheckbox('Alpha');

      await expect(focused).toBeFocused();

      await grid.scrollToBottom();
      await expect(grid.dropdown).toBeHidden();

      await grid.scrollToTop();
      await expect(grid.dropdown).toBeVisible();
      await expect(focused).toBeFocused();
    });

    test('does not return once the edit ended while it was hidden', async({ page }) => {
      await grid.openEditorAt(2, 1);
      await grid.scrollToBottom();

      // Escape ends the edit while the list is hidden.
      await page.keyboard.press('Escape');
      await expect.poll(async() => (await grid.editorStatus()).state).toBe('STATE_VIRGIN');

      await grid.scrollToTop();
      await expect(grid.cell(2, 1)).toBeVisible();
      expect(await grid.editorStatus()).toEqual({ state: 'STATE_VIRGIN', opened: false });
      await expect(grid.dropdown).toBeHidden();
      // The list had the focus as it hid, so the end of the edit hands it to the cell.
      await expect(grid.cell(2, 1)).toBeFocused();
    });

    test('does not carry the picks of an edit that ended while hidden into the next one', async({ page }) => {
      await grid.openEditorAt(2, 1);
      await grid.optionCheckbox('Bravo').check();
      await grid.scrollToBottom();

      await page.keyboard.press('Escape');
      await expect.poll(async() => (await grid.editorStatus()).state).toBe('STATE_VIRGIN');

      await grid.scrollToTop();
      await grid.openEditorAt(3, 1);
      await expect(grid.optionCheckbox('Alpha')).toBeVisible();
      await expect(grid.optionCheckbox('Bravo')).not.toBeChecked();
    });

    test('returns with the scroll position of its options', async() => {
      await grid.openEditorAt(2, 3);
      await grid.scrollListTo(120);

      await grid.scrollToBottom();
      await expect(grid.dropdown).toBeHidden();

      await grid.scrollToTop();
      await expect(grid.dropdown).toBeVisible();
      expect(await grid.listScrollTop()).toBe(120);
    });

    test('leaves the focus where the user moved it while the list was hidden', async() => {
      await grid.openEditorAt(2, 1);
      await grid.scrollToBottom();
      await grid.outsideField().focus();

      await grid.scrollToTop();
      await expect(grid.dropdown).toBeVisible();
      await expect(grid.outsideField()).toBeFocused();
    });

    test('moves nothing on an arrow key while the list is hidden', async({ page }) => {
      await grid.openEditorAt(2, 2);
      await expect(grid.optionCheckbox('Alpha')).toBeFocused();
      await grid.scrollToBottom();

      await page.keyboard.press('ArrowDown');

      await grid.scrollToTop();
      await expect(grid.optionCheckbox('Alpha')).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(grid.optionCheckbox('Bravo')).toBeFocused();
    });

    test('moves nothing on ArrowUp while the list is hidden', async({ page }) => {
      await grid.openEditorAt(2, 2);
      await page.keyboard.press('ArrowDown');
      await expect(grid.optionCheckbox('Bravo')).toBeFocused();
      await grid.scrollToBottom();

      await page.keyboard.press('ArrowUp');

      await grid.scrollToTop();
      await expect(grid.optionCheckbox('Bravo')).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(grid.optionCheckbox('Alpha')).toBeFocused();
    });

    test('stays open and keeps its arrow keys after a printable key while the list is hidden', async({ page }) => {
      await grid.openEditorAt(2, 2);
      await expect(grid.optionCheckbox('Alpha')).toBeFocused();
      await grid.scrollToBottom();

      await page.keyboard.press('x');

      await grid.scrollToTop();
      await expect(grid.dropdown).toBeVisible();
      expect(await grid.editorStatus()).toEqual({ state: 'STATE_EDITING', opened: true });
      await expect(grid.optionCheckbox('Alpha')).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(grid.optionCheckbox('Bravo')).toBeFocused();
      expect(await grid.editorStatus()).toEqual({ state: 'STATE_EDITING', opened: true });
    });

    test('leaves the focus outside when the edit ends while the list is hidden', async() => {
      await grid.openEditorAt(2, 1);
      await grid.scrollToBottom();
      await grid.outsideField().focus();

      await grid.destroyEditor();

      await grid.scrollToTop();
      await expect(grid.cell(2, 1)).toBeVisible();
      await expect(grid.outsideField()).toBeFocused();
    });
  });
}
