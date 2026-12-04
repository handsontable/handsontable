import { test, expect } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';
import { type UiHostWindow } from '../fixtures/pages/UiHostPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * One row more than the choices, so every option is drawn on every theme.
 */
const VISIBLE_ROWS = CHOICES.length + 1;

/**
 * Values the list holds, so the editor opens with the equal entry highlighted.
 */
const DATA = [['red'], ['green'], ['blue'], ['gray']];

test.describe('dropdown editor: ARIA attributes', () => {
  let grid: ListEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('the field names the open list and its highlighted option', async({ page }) => {
    await grid.buildGrid({
      data: DATA,
      columns: [{ editor: 'dropdown', source: CHOICES }],
    });
    await grid.selectCell(0, 0);

    // The list does not exist until the editor opens, so the field names none yet.
    await expect.poll(() => grid.fieldAria()).toMatchObject({
      role: 'combobox',
      hasPopup: 'listbox',
      expanded: 'false',
      autocomplete: 'list',
      controls: null,
    });

    await page.keyboard.press('Enter');

    const list = grid.combobox();

    await list.expectOpen();
    await expect(list.input).toHaveAttribute('type', 'text');
    await expect.poll(() => grid.fieldAria()).toMatchObject({ expanded: 'true' });
    await expect.poll(() => list.highlightedOption()).toBe('red');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'red', inList: true },
    });
  });

  test('the list has the listbox role and each option its position in the list', async() => {
    await grid.buildGrid({
      data: DATA,
      columns: [{ editor: 'dropdown', source: CHOICES, visibleRows: VISIBLE_ROWS }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.highlightedOption()).toBe('red');
    await expect.poll(() => list.references()).toMatchObject({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'red', inList: true },
    });

    expect(await list.listAria()).toEqual({ role: 'listbox', live: null, relevant: null });
    await expect.poll(() => list.optionAria()).toEqual(CHOICES.map((label, index) => ({
      label,
      id: expect.any(String),
      role: 'option',
      selected: label === 'red',
      setSize: `${CHOICES.length}`,
      posInSet: `${index + 1}`,
    })));
    expect(new Set((await list.optionAria()).map(option => option.id)).size).toBe(CHOICES.length);
  });

  test('the list scrolled to the best choice marks that choice as selected', async() => {
    await grid.buildGridWith(async() => {
      await (window as unknown as UiHostWindow).buildGrid({
        data: [['11'], [], []],
        type: 'dropdown',
        cells: () => ({ type: 'dropdown', source: Array.from({ length: 100 }, (_, i) => i + 1) }),
        width: 200,
        height: 'auto',
      });
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.highlightedOption()).toBe('11');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: '11', inList: true },
    });
    expect(await list.listAria()).toEqual({ role: 'listbox', live: null, relevant: null });
  });

  test('a function source leaves out the size and the position of each option', async() => {
    await grid.buildGridWith(async({ choices, data, visibleRows }) => {
      await (window as unknown as UiHostWindow).buildGrid({
        data,
        columns: [{
          editor: 'dropdown',
          source: (_query: string, callback: (items: string[]) => void) => callback(choices),
          visibleRows,
        }],
      });
    }, { choices: CHOICES, data: DATA, visibleRows: VISIBLE_ROWS });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.highlightedOption()).toBe('red');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'red', inList: true },
    });
    expect(await list.listAria()).toEqual({ role: 'listbox', live: null, relevant: null });
    await expect.poll(() => list.optionAria()).toEqual(CHOICES.map(label => ({
      label,
      id: expect.any(String),
      role: 'option',
      selected: label === 'red',
      setSize: null,
      posInSet: null,
    })));
    expect(new Set((await list.optionAria()).map(option => option.id)).size).toBe(CHOICES.length);
  });

  test('an empty value leaves the field without an active option', async() => {
    await grid.buildGrid({
      data: [[null]],
      columns: [{ editor: 'dropdown', source: CHOICES }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    // The list is drawn, so the absence below is not an editor that has not queried yet.
    await expect.poll(() => list.optionLabels()).toContain('yellow');

    expect((await grid.fieldAria())?.activeDescendant).toBeNull();
    expect((await list.references()).activeDescendant).toBeNull();
    expect(await list.highlightedOption()).toBeNull();
  });
});
