import { test, expect } from '../fixtures/test';
import { AutocompleteEditorListPage } from '../fixtures/pages/AutocompleteEditorListPage';
import { type UiHostWindow } from '../fixtures/pages/UiHostPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * The window of the page a spec's in-page `source` reports to: the recorder of the page object, and the
 * answer function a test releases later.
 */
interface SourceWindow extends UiHostWindow {
  htRecord(name: string, payload?: unknown): void;
  hot: unknown;
  htRelease?: () => void;
}

/**
 * What the list a user opens holds: the choices an `autocomplete` column offers from every kind of
 * `source`, and how the editor refreshes and hides that list. The list is drawn by a query the editor
 * defers, so every read of it is polled.
 */
test.describe('autocomplete editor choices', () => {
  let grid: AutocompleteEditorListPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorListPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor on the first cell and waits for its list to be open.
   */
  async function openFirstCell(): Promise<void> {
    await grid.openEditor(0, 0);
    await grid.combobox().expectOpen();
  }

  for (const kind of ['array', 'function'] as const) {
    test(`lists the first choices of ${kind === 'array' ? 'an array' : 'a function'} source`, async() => {
      await grid.buildChoiceGrid(kind, CHOICES);
      await openFirstCell();

      await expect.poll(async() => (await grid.combobox().optionLabels()).slice(0, 5)).toEqual(CHOICES.slice(0, 5));
    });
  }

  test('calls a function source with the instance, the row and the column of the edited cell', async() => {
    await grid.buildChoiceGrid('function', CHOICES);
    await grid.clearRecorded();
    await openFirstCell();

    await expect.poll(() => grid.recorded('source')).toEqual([{ row: 0, col: 0, ownInstance: true }]);
  });

  test('lists the choices a function source answers after the editor opened', async({ page }) => {
    await grid.installRecorder();
    await grid.buildGridWith(async(answers) => {
      const win = window as unknown as SourceWindow;

      await win.buildGrid({
        columns: [{
          editor: 'autocomplete',
          source(_query: string, process: (values: string[]) => void) {
            win.htRecord('source');
            win.htRelease = () => process(answers);
          },
        }],
      });
    }, CHOICES);
    await grid.openEditor(0, 0);
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    // The source has been asked once and has not answered, so the list holds nothing yet.
    await expect.poll(() => grid.recorded('source')).toHaveLength(1);
    expect(await grid.combobox().optionLabels()).toEqual([]);

    await page.evaluate(() => (window as unknown as SourceWindow).htRelease!());

    await grid.combobox().expectOpen();
    await expect.poll(async() => (await grid.combobox().optionLabels()).slice(0, 5)).toEqual(CHOICES.slice(0, 5));
    expect(await grid.recorded('source')).toHaveLength(1);
  });

  test('lists string and numeric choices alike', async() => {
    await grid.buildGrid({ columns: [{ editor: 'autocomplete', source: ['1', '2', 3, '4', 5, 6] }] });
    await openFirstCell();

    await expect.poll(async() => (await grid.combobox().optionLabels()).slice(0, 5)).toEqual(['1', '2', '3', '4', '5']);
  });

  test('lists string and numeric choices alike when the cell held data that was cleared', async({ page }) => {
    await grid.buildGrid({
      data: Array.from({ length: 10 }, (_, row) => [`A${row + 1}`]),
      columns: [{ editor: 'autocomplete', source: ['1', '2', 3, '4', 5, 6] }],
    });
    await grid.selectCell(0, 0);
    await page.keyboard.press('Backspace');
    await expect.poll(() => grid.dataAtCell(0, 0)).toBe(null);

    await page.keyboard.press('Enter');
    await grid.combobox().expectOpen();

    await expect.poll(async() => (await grid.combobox().optionLabels()).slice(0, 5)).toEqual(['1', '2', '3', '4', '5']);
  });

  test('refreshes its list once when the user presses a key and not when the pointer crosses the list', async({ page }) => {
    await grid.trackChoiceListUpdates();
    await grid.buildGrid({ columns: [{ editor: 'autocomplete', source: CHOICES }, {}] });
    await openFirstCell();

    const list = grid.combobox();

    await expect.poll(async() => (await list.optionLabels()).length).toBeGreaterThan(0);

    const opened = await grid.choiceListUpdates();

    // The pointer enters the list, leaves it for another cell, and enters it again.
    await list.hoverOption('yellow');
    await grid.cell(1, 1).hover();
    await list.hoverOption('yellow');

    await page.keyboard.type('r');
    // The query of the key runs after any query the pointer would have queued, so the list holding the
    // answer to the key means every query that was going to run has run.
    await expect.poll(async() => (await list.optionLabels())[0]).toBe('red');

    expect(await grid.choiceListUpdates()).toBe(opened + 1);
  });

  test('hides the list when no entry matches the typed text and shows it again for the next cell', async({ page }) => {
    await grid.buildGrid({
      data: [[''], [''], ['']],
      columns: [{ editor: 'autocomplete', source: CHOICES }],
    });
    await openFirstCell();

    await page.keyboard.type('none');
    await expect(grid.combobox().input).toHaveValue('none');
    await grid.combobox().expectClosed();

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('none');

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await grid.combobox().expectOpen();
    await expect.poll(async() => (await grid.combobox().optionLabels()).slice(0, 3)).toEqual(CHOICES.slice(0, 3));
  });

  test('begins editing once for a double click on each cell', async({ page }) => {
    await grid.trackBeginEditing();
    await grid.installRecorder();
    await grid.buildGridWith(async(choices) => {
      const win = window as unknown as SourceWindow;

      await win.buildGrid({
        columns: [{}, {}, { type: 'autocomplete', source: choices }],
        afterBeginEditing(row: number, col: number) {
          win.htRecord('beginEditing', { row, col });
        },
      });
    }, CHOICES);

    // `afterBeginEditing` runs only for an editor that was not already editing, so it cannot tell a
    // second call from the first: the count of calls to `beginEditing()` itself can.
    await grid.doubleClickCell(0, 2);
    await expect.poll(() => grid.recorded('beginEditing')).toEqual([{ row: 0, col: 2 }]);
    expect(await grid.beginEditingCalls()).toBe(1);
    // The open list covers the cell below, so the edit ends before the next cell is pressed.
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);

    await grid.doubleClickCell(1, 2);
    await expect.poll(() => grid.recorded('beginEditing')).toEqual([{ row: 0, col: 2 }, { row: 1, col: 2 }]);
    expect(await grid.beginEditingCalls()).toBe(2);
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);

    await grid.doubleClickCell(2, 2);
    await expect.poll(() => grid.recorded('beginEditing'))
      .toEqual([{ row: 0, col: 2 }, { row: 1, col: 2 }, { row: 2, col: 2 }]);
    expect(await grid.beginEditingCalls()).toBe(3);
    await grid.combobox().expectOpen();
  });

  test('sorts a copy of the array it is handed when sortByRelevance is false', async() => {
    await grid.buildGrid({ editor: 'autocomplete', source: CHOICES, sortByRelevance: false, height: 1000 });
    await openFirstCell();
    // The first query is deferred and answers with the choices of the source: a list handed over before
    // it ran would be drawn over by it.
    await expect.poll(async() => (await grid.combobox().optionLabels()).length).toBeGreaterThan(0);

    // `updateChoicesList()` is public API, so it sorts a copy and leaves the caller's array alone.
    const callerOwned = await grid.updateChoicesListWith(['orange', 'apple', 'banana']);

    expect(callerOwned).toEqual(['orange', 'apple', 'banana']);
    // ...and the list shows exactly the choices it was handed, sorted.
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['apple', 'banana', 'orange']);
  });
});
