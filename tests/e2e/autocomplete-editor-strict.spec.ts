import { type Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

const DATA = [['one', 'two'], ['three', 'four']];

type SourceMode = 'sync' | 'async';

/**
 * The window of the page the source of a recording grid reports to: the recorder of the page object, and
 * the answers an async source holds back until a test releases them.
 */
interface RecordingWindow {
  buildGrid(s: unknown): Promise<void>;
  htRecord(name: string, payload?: unknown): void;
  htPendingAnswers?: Array<() => void>;
}

interface RecordingGrid {
  mode: SourceMode;
  list: string[];
  allowInvalid: boolean;
}

test.describe('autocomplete editor in strict mode', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Builds a strict `autocomplete` column whose `source` function answers with `list` at once, or holds
   * its answer until `releaseAnswers()` runs, and records every call of the source, `afterValidate` and
   * `afterChange`.
   *
   * @param {RecordingGrid} options The answer of the source and the `allowInvalid` setting.
   */
  async function buildRecordingGrid(options: RecordingGrid): Promise<void> {
    await grid.installRecorder();
    await grid.buildGridWith(async({ mode, list, allowInvalid }: RecordingGrid) => {
      const win = window as unknown as RecordingWindow;

      await win.buildGrid({
        data: [['one', 'two'], ['three', 'four']],
        columns: [
          {
            type: 'autocomplete',
            source(query: string, process: (choices: string[]) => void) {
              win.htRecord('source', query);

              if (mode === 'async') {
                (win.htPendingAnswers ??= []).push(() => process(list));
              } else {
                process(list);
              }
            },
            allowInvalid,
            strict: true,
          },
          {},
        ],
        afterValidate(valid: boolean) {
          win.htRecord('afterValidate', valid);
        },
        afterChange(_changes: unknown, source: string) {
          win.htRecord('afterChange', source);
        },
      });
    }, options);
  }

  /**
   * Lets the async source answer every question it holds.
   *
   * @param {Page} page The page.
   */
  async function releaseAnswers(page: Page): Promise<void> {
    await page.evaluate(() => {
      const win = window as unknown as RecordingWindow;

      win.htPendingAnswers?.splice(0).forEach(answer => answer());
    });
  }

  for (const mode of ['sync', 'async'] as const) {
    test.describe(`with ${mode === 'sync' ? 'a sync' : 'an async'} source`, () => {
      test('refuses a value the source does not list when invalid values are not allowed', async({ page }) => {
        await buildRecordingGrid({ mode, list: [], allowInvalid: false });

        await grid.setDataAtCell(0, 0, 'unexistent');

        if (mode === 'async') {
          // The source was asked and has not answered: the edit waits for the answer.
          await expect.poll(() => grid.recorded('source')).toEqual(['unexistent']);
          expect(await grid.recorded('afterValidate')).toEqual([]);
          await releaseAnswers(page);
        }

        // The validation is the positive control: it ran, and what it decided is what stays.
        await expect.poll(() => grid.recorded('afterValidate')).toEqual([false]);
        expect(await grid.data()).toEqual(DATA);
        expect(await grid.recorded('source')).toEqual(['unexistent']);
        // Only the load of the data changed the grid: a refused edit raises no change.
        expect(await grid.recorded('afterChange')).toEqual(['loadData']);
      });

      test('takes a value the source lists', async({ page }) => {
        await buildRecordingGrid({ mode, list: CHOICES, allowInvalid: false });

        await grid.setDataAtCell(0, 0, 'yellow');

        if (mode === 'async') {
          // The source was asked and has not answered: the cell still holds its value.
          await expect.poll(() => grid.recorded('source')).toEqual(['yellow']);
          expect(await grid.data()).toEqual(DATA);
          await releaseAnswers(page);
        }

        await expect.poll(() => grid.recorded('afterValidate')).toEqual([true]);
        // The edit wrote the one cell it named.
        await expect.poll(() => grid.data()).toEqual([['yellow', 'two'], ['three', 'four']]);
        expect(await grid.recorded('source')).toEqual(['yellow']);
        expect(await grid.recorded('afterChange')).toEqual(['loadData', 'edit']);
      });
    });
  }

  test('takes a value the source does not list, and marks the cell invalid, when invalid values are allowed', async() => {
    await buildRecordingGrid({ mode: 'sync', list: [], allowInvalid: true });

    expect(await grid.cellMeta(0, 0, 'valid')).not.toBe(false);
    await expect(grid.cell(0, 0)).not.toHaveClass(/htInvalid/);

    await grid.setDataAtCell(0, 0, 'unexistent');

    await expect.poll(() => grid.data()).toEqual([['unexistent', 'two'], ['three', 'four']]);
    await expect.poll(() => grid.cellMeta(0, 0, 'valid')).toBe(false);
    await expect(grid.cell(0, 0)).toHaveClass(/htInvalid/);
  });

  test.describe('closing the editor with an invalid value in it', () => {
    const SOURCE = ['Yellow', 'Red', 'Orange', 'Green', 'Blue'];

    test.beforeEach(async({ page }) => {
      await grid.buildGrid({
        data: [['Yellow', 'two'], ['Red', 'four']],
        columns: [{ type: 'autocomplete', source: SOURCE, strict: true, allowInvalid: true }, {}],
      });
      await grid.openEditor(0, 0);
      await grid.combobox().expectOpen();
      await expect(grid.combobox().input).toHaveValue('Yellow');

      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('Purple');
      await expect(grid.combobox().input).toHaveValue('Purple');
      // No choice holds the text, so the list has nothing to show and hides, with the editor still open.
      await grid.combobox().expectClosed();
      expect(await grid.isEditorOpened()).toBe(true);
    });

    test('saves it when a press on another cell of the table closes the editor', async() => {
      await grid.cell(1, 1).click();

      await expect.poll(() => grid.isEditorOpened()).toBe(false);
      await expect.poll(() => grid.dataAtCell(0, 0)).toBe('Purple');
    });

    test('saves it when a press outside of the table closes the editor', async() => {
      await grid.clickOutside();

      await expect.poll(() => grid.isEditorOpened()).toBe(false);
      await expect.poll(() => grid.dataAtCell(0, 0)).toBe('Purple');
    });
  });

  test.describe('completing the typed text to the best matching choice', () => {
    test.beforeEach(async({ page }) => {
      await grid.buildGrid({
        columns: [{ editor: 'autocomplete', source: CHOICES, strict: true }],
      });
      expect(await grid.dataAtCell(0, 0)).toBeNull();
      await grid.openEditor(0, 0);
      await grid.combobox().expectOpen();

      await page.keyboard.type('b');
      await expect.poll(() => grid.combobox().optionLabels()).toEqual(['blue', 'black']);
      await expect.poll(() => grid.combobox().highlightedOption()).toBe('blue');
    });

    test('stores the highlighted choice on Enter', async({ page }) => {
      await page.keyboard.press('Enter');

      await grid.combobox().expectClosed();
      await expect.poll(() => grid.dataAtCell(0, 0)).toBe('blue');
    });

    test('stores the highlighted choice on Tab', async({ page }) => {
      await page.keyboard.press('Tab');

      await grid.combobox().expectClosed();
      await expect.poll(() => grid.dataAtCell(0, 0)).toBe('blue');
    });
  });

  test('highlights the choice that equals the value of the cell when the editor opens', async() => {
    await grid.buildGrid({
      data: [['yellow'], ['red'], ['blue']],
      columns: [{
        editor: 'autocomplete',
        source: ['red', 'dark-yellow', 'yellow', 'light-yellow', 'black'],
        strict: true,
      }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    // The list narrows to the entries that hold the value, and the entry that equals it is the one marked.
    await expect.poll(() => list.optionLabels()).toEqual(['dark-yellow', 'yellow', 'light-yellow']);
    await expect.poll(() => list.highlightedOption()).toBe('yellow');
  });

  test('picks from a list whose cell data is read through a function', async() => {
    await grid.buildGridWith(async() => {
      const win = window as unknown as { buildGrid(s: unknown): Promise<void> };

      /**
       * A record that reads and writes its attributes through `attr()`.
       *
       * @param {object} initial The attributes.
       * @returns {object} The record.
       */
      function Model(initial: Record<string, unknown>) {
        const data: Record<string, unknown> = { id: undefined, name: undefined, address: undefined, ...initial };
        const model = {
          attr(name: string, value?: unknown) {
            if (value === undefined) {
              return data[name];
            }
            data[name] = value;

            return model;
          },
        };

        return model;
      }

      const accessor = (name: string) => (obj: ReturnType<typeof Model>, value?: unknown) => obj.attr(name, value);

      await win.buildGrid({
        data: [
          Model({ id: 1, name: 'Ted Right', address: '' }),
          Model({ id: 2, name: 'Frank Honest', address: '' }),
          Model({ id: 3, name: 'Joan Well', address: '' }),
        ],
        dataSchema: Model,
        colHeaders: ['ID', 'Name', 'Address'],
        columns: [
          { data: accessor('id'), type: 'autocomplete', source: ['1', '2', '3'], filter: false, strict: true },
          { data: accessor('name') },
          { data: accessor('address') },
        ],
        minSpareRows: 1,
      });
    });

    await grid.openEditor(0, 0);
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['1', '2', '3']);

    await grid.combobox().pickOption('2');

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('2');
    expect(await grid.isEditorOpened()).toBe(false);
  });
});
