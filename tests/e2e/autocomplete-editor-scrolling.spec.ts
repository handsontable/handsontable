import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

// leg-declarations: ignore geometry-helper -- isScrollable() compares the holder's scrollHeight with its clientHeight, and the list is as tall as its ten rows on every theme, so only the option count decides
test.describe('autocomplete editor list and scrolling', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  // The list shows ten choices at most. It scrolls when it holds more, and does not otherwise.
  test('scrolls the list only when it holds more than ten choices', async() => {
    expect(CHOICES.length).toBeGreaterThan(10);

    await grid.buildGrid({
      data: [['', 'two', 'three'], ['four', 'five', 'six']],
      columns: [{ type: 'autocomplete', source: CHOICES, allowInvalid: false, strict: false }, {}, {}],
    });
    await grid.selectCell(0, 0);
    await grid.arrow(0, 0).click();

    await grid.combobox().expectOpen();
    await expect.poll(() => grid.combobox().isScrollable()).toBe(true);

    await grid.page.keyboard.press('Escape');
    await grid.combobox().expectClosed();

    // Nine choices fit in the ten rows of the list.
    await grid.updateSettings({
      columns: [{ type: 'autocomplete', source: CHOICES.slice(3), allowInvalid: false, strict: false }, {}, {}],
    });
    await grid.selectCell(0, 0);
    await grid.arrow(0, 0).click();

    await grid.combobox().expectOpen();
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(CHOICES.slice(3));
    expect(await grid.combobox().isScrollable()).toBe(false);
  });

  // A small scroll of the grid moves the open editor with its cell. It must not hide it, and a scroll that
  // takes the cell out of view hides it.
  test('keeps the editor and its list open while the grid scrolls a little, and hides them once its cell is out of view', async() => {
    await grid.buildGrid({
      data: Array.from({ length: 100 }, () => ['', '', '']),
      width: 300,
      height: 200,
      columns: [{ type: 'autocomplete', source: CHOICES, allowInvalid: false, strict: false }, {}, {}],
    });
    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();

    // The pointer rests on the last column, which the list does not cover.
    await grid.scrollGridBy(5, 2, 2);
    expect(await grid.isEditorOpened()).toBe(true);
    await grid.combobox().expectOpen();

    await grid.scrollGridBy(15, 2, 2);
    expect(await grid.isEditorOpened()).toBe(true);
    await grid.combobox().expectOpen();

    // Positive control: a scroll that takes the edited cell out of view hides the editor and its list, and
    // the same helper and the same settle are read with no poll. A settle too short for the editor to react
    // would leave it open here, and the two checks above would prove nothing.
    await grid.scrollGridBy(400, 2, 2);
    expect(await grid.isEditorOpened()).toBe(false);
    await grid.combobox().expectClosed();
  });
});
