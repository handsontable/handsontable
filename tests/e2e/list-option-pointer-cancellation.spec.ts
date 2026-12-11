import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import { DropdownObjectValuesPage } from '../fixtures/pages/DropdownObjectValuesPage';
import { ListOptionStalePressPage } from '../fixtures/pages/ListOptionStalePressPage';

/**
 * WCAG 2.5.2 Pointer Cancellation for the option list of the dropdown and autocomplete editors.
 *
 * The list used to pick, save and close on the mouse press, so a user who pressed the wrong option
 * could not back out. Now the press only highlights the option, and the pick happens when the pointer
 * is released on the same option. A release anywhere else cancels it and puts the highlight back, so
 * a later Enter cannot commit the option that was pressed.
 *
 * Row 1 is the empty row of the fixture, so a stored `null` proves nothing was committed. Column 0
 * is a dropdown, column 1 a strict autocomplete; both list the same three countries. The autocomplete
 * opens with its first option highlighted, the dropdown with none, so they differ in what a cancelled
 * press restores and in how many arrow presses reach `pressed`.
 */
const LISTS = [
  { name: 'dropdown', col: 0, pressed: 'Poland', other: 'Japan', restored: [], arrows: 2 },
  { name: 'autocomplete', col: 1, pressed: 'Poland (PLN)', other: 'Japan (JPY)', restored: ['United States (USD)'], arrows: 1 },
];
const EMPTY_ROW = 1;

test.describe('option list pointer cancellation', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  for (const { name, col, pressed, other, restored, arrows } of LISTS) {
    test.describe(name, () => {
      let grid: DropdownObjectValuesPage;

      test.beforeEach(async({ page, theme, bundle }) => {
        grid = new DropdownObjectValuesPage(page, theme, bundle);
        await grid.goto();
        await grid.openEditor(EMPTY_ROW, col);
      });

      test('a press alone highlights the option and commits nothing', async() => {
        await grid.pressOption(pressed);

        await expect.poll(() => grid.list.highlightedOptions()).toEqual([pressed]);
        await grid.list.expectOptionVisible(pressed);
        expect(await grid.storedEntryAt(EMPTY_ROW, col)).toBe('null');
      });

      test('a release on the pressed option picks it and closes the list', async() => {
        await grid.pressOption(pressed);
        await grid.releaseOnOption(pressed);

        await expect.poll(() => grid.storedEntryAt(EMPTY_ROW, col)).toBe('entry:PL');
        // A closed editor shows no list at all, which only the holder-independent count sees.
        await expect.poll(() => grid.list.displayedListCount()).toBe(0);
      });

      test('a release on another option cancels the pick and leaves the list open', async() => {
        await grid.pressOption(pressed);
        await grid.releaseOnOption(other);

        await grid.list.expectOptionVisible(pressed);
        // The highlight went back to where it was before the press, not to either option.
        await expect.poll(() => grid.list.highlightedOptions()).toEqual(restored);
        expect(await grid.storedEntryAt(EMPTY_ROW, col)).toBe('null');
      });

      test('a release outside the grid cancels the pick, and a later Enter does not commit the pressed option', async({ page }) => {
        await grid.pressOption(pressed);
        await grid.releaseOutsideGrid();

        await grid.list.expectOptionVisible(pressed);
        expect(await grid.storedEntryAt(EMPTY_ROW, col)).toBe('null');

        await page.keyboard.press('Enter');

        // A closed editor shows no list at all, which only the holder-independent count sees.
        await expect.poll(() => grid.list.displayedListCount()).toBe(0);
        expect(await grid.storedEntryAt(EMPTY_ROW, col)).not.toBe('entry:PL');
      });

      test('a key pressed while the button is held cancels the press, so Enter does not commit the pressed option', async({ page }) => {
        await grid.pressOption(pressed);
        await expect.poll(() => grid.list.highlightedOptions()).toEqual([pressed]);

        await page.keyboard.press('Enter');

        // Enter settles the edit and closes the editor, with the option that was current before the press.
        await expect.poll(() => grid.list.displayedListCount()).toBe(0);
        expect(await grid.storedEntryAt(EMPTY_ROW, col)).not.toBe('entry:PL');

        await grid.releaseOutsideGrid();

        expect(await grid.storedEntryAt(EMPTY_ROW, col)).not.toBe('entry:PL');
      });

      test('a release that never arrived leaves nothing behind for the next unrelated mouseup to rewind', async({ page }) => {
        await grid.pressOption(pressed);
        await expect.poll(() => grid.list.highlightedOptions()).toEqual([pressed]);

        // The window loses the focus with the button held (an alt-tab), so the release is lost.
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        await page.keyboard.press('ArrowDown');

        const moved = await grid.list.highlightedOptions();

        // The precondition: the arrow key made another option current, one a rewind would undo.
        expect(moved).toHaveLength(1);
        expect(moved).not.toEqual(restored);
        await grid.releaseOutsideGrid();

        expect(await grid.list.highlightedOptions()).toEqual(moved);
      });

      test('a press by the right button picks nothing and leaves no highlight on the option', async() => {
        await grid.pressOption(pressed, 'right');

        await grid.list.expectOptionVisible(pressed);
        await expect.poll(() => grid.list.highlightedOptions()).toEqual(restored);

        await grid.releaseOnOption(pressed, 'right');

        await grid.list.expectOptionVisible(pressed);
        expect(await grid.storedEntryAt(EMPTY_ROW, col)).toBe('null');
      });

      test('a plain click picks the option', async() => {
        await grid.list.pickOption(pressed);

        await expect.poll(() => grid.storedEntryAt(EMPTY_ROW, col)).toBe('entry:PL');
      });

      test('the arrow keys and Enter pick the option', async({ page }) => {
        for (let i = 0; i < arrows; i++) {
          await page.keyboard.press('ArrowDown');
        }

        await expect.poll(() => grid.list.highlightedOptions()).toEqual([pressed]);

        await page.keyboard.press('Enter');

        await expect.poll(() => grid.storedEntryAt(EMPTY_ROW, col)).toBe('entry:PL');
      });

      test.describe('on a touch screen', () => {
        test.use({ hasTouch: true });

        test('a tap picks the option', async() => {
          await grid.list.tapOption(pressed);

          await expect.poll(() => grid.storedEntryAt(EMPTY_ROW, col)).toBe('entry:PL');
          // A closed editor shows no list at all, which only the holder-independent count sees.
          await expect.poll(() => grid.list.displayedListCount()).toBe(0);
        });
      });
    });
  }
});

/**
 * A press held on an option while an asynchronous `source` answers with another list rests on a list that
 * is not the one the user pressed on. The release must pick nothing, and the Enter after it must not commit a
 * choice of the new list: the cell keeps the text the user typed.
 */
test.describe('option list press while the source answers', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  const FIRST_LIST = ['beta', 'delta', 'gamma'];
  const NEW_LIST = ['apple', 'avocado', 'apricot'];

  test('a release after the list changed picks nothing, and Enter keeps the typed text', async({
    page, theme, bundle,
  }) => {
    const grid = new ListOptionStalePressPage(page, theme, bundle);

    await grid.goto();
    await grid.buildGridWithHeldSource();
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await expect.poll(() => grid.heldQueries()).toEqual([{ query: '', answered: false }]);
    await grid.answerQuery(0, FIRST_LIST);
    await list.expectOpen();
    await expect.poll(() => list.optionLabels()).toEqual(FIRST_LIST);

    // Typing asks for a new list; the answer is held back while the press goes down.
    await expect(list.input).toBeFocused();
    await page.keyboard.type('a');
    await expect.poll(() => grid.heldQueries()).toEqual([
      { query: '', answered: true },
      { query: 'a', answered: false },
    ]);

    await grid.pressOption('delta');
    await expect.poll(() => list.highlightedOptions()).toEqual(['delta']);

    await grid.answerQuery(1, NEW_LIST);
    // The precondition: the press is held on a list that is gone, and the pointer now rests on a row of the new one.
    await expect.poll(() => list.optionLabels()).toEqual(NEW_LIST);

    await grid.releasePointer();

    await list.expectOpen();
    expect(await grid.valueOf(0, 0)).toBe('');
    // The pressed row is no pick: no option of the new list is the current one.
    await expect.poll(() => list.highlightedOptions()).toEqual([]);

    await page.keyboard.press('Enter');

    await list.expectClosed();
    await expect.poll(() => grid.valueOf(0, 0)).toBe('a');
  });
});
