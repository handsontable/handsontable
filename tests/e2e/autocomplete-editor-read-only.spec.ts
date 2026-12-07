import { test, expect } from '../fixtures/test';
import { AutocompleteEditorGridPage } from '../fixtures/pages/AutocompleteEditorGridPage';

/**
 * An `autocomplete` column whose first cell is read only: its `source` is a function that records every
 * question it is asked and answers with no choice.
 */
test.describe('autocomplete source of a read-only cell', () => {
  let grid: AutocompleteEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorGridPage(page, theme, bundle);
    await grid.goto();
    await grid.installRecorder();
    await grid.buildGridWith(async() => {
      const win = window as unknown as {
        buildGrid(s: unknown): Promise<void>;
        htRecord(name: string, payload?: unknown): void;
      };

      await win.buildGrid({
        data: [['one', 'two'], ['three', 'four']],
        columns: [
          {
            type: 'autocomplete',
            source(query: string, process: (choices: string[]) => void) {
              win.htRecord('source', query);
              process([]);
            },
            allowInvalid: false,
            strict: true,
          },
          {},
        ],
        cells(row: number, col: number) {
          return row === 0 && col === 0 ? { readOnly: true } : {};
        },
      });
    });
  });

  test('is not asked when the cell is selected', async() => {
    expect(await grid.cellMeta(0, 0, 'readOnly')).toBe(true);
    expect(await grid.recorded('source')).toEqual([]);

    await grid.selectCell(0, 0);
    await expect.poll(() => grid.selected()).toEqual([[0, 0, 0, 0]]);

    expect(await grid.recorded('source')).toEqual([]);
    expect(await grid.cellMeta(1, 0, 'readOnly')).toBeFalsy();

    await grid.selectCell(1, 0);
    await expect.poll(() => grid.selected()).toEqual([[1, 0, 1, 0]]);

    // Selecting an editable cell asks nothing either: only an open editor does.
    expect(await grid.recorded('source')).toEqual([]);

    await grid.openEditor(1, 0);
    await expect.poll(() => grid.recorded('source')).toEqual(['three']);
  });

  test('is not asked when the arrow of the cell is pressed, and is asked once for an editable cell', async() => {
    await grid.selectCell(0, 0);
    await expect.poll(() => grid.selected()).toEqual([[0, 0, 0, 0]]);

    await grid.arrow(0, 0).click();

    expect(await grid.isEditorOpened()).toBe(false);
    expect(await grid.recorded('source')).toEqual([]);

    // The same press on an editable cell asks the source: the control that the press reaches it.
    await grid.selectCell(1, 0);
    await expect.poll(() => grid.selected()).toEqual([[1, 0, 1, 0]]);
    await grid.arrow(1, 0).click();

    await expect.poll(() => grid.recorded('source')).toEqual(['three']);
  });
});
