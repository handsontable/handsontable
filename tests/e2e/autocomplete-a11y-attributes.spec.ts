import { test, expect } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

test.describe('autocomplete editor: ARIA attributes', () => {
  let grid: ListEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('the field names the open list and its highlighted option', async({ page }) => {
    await grid.buildGrid({
      data: [[null]],
      columns: [{ editor: 'autocomplete', source: CHOICES, strict: true }],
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
    expect((await grid.fieldAria())?.controls).not.toBeNull();

    await expect.poll(() => list.highlightedOption()).toBe('yellow');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'yellow', inList: true },
    });
  });

  test('the list has the listbox role and each option its position in the source', async() => {
    await grid.buildGrid({
      data: [[null]],
      columns: [{ editor: 'autocomplete', source: CHOICES, strict: true }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.highlightedOption()).toBe('yellow');
    await expect.poll(() => list.references()).toMatchObject({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'yellow', inList: true },
    });

    expect(await list.listAria()).toEqual({ role: 'listbox', live: null, relevant: null });

    const labels = await list.optionLabels();
    const options = await list.optionAria();

    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every(label => CHOICES.includes(label))).toBe(true);
    expect(options).toEqual(labels.map(label => ({
      role: 'option',
      setSize: `${CHOICES.length}`,
      posInSet: `${CHOICES.indexOf(label) + 1}`,
    })));
  });

  test('the list scrolled to the best choice marks that choice as selected', async() => {
    await grid.buildGridWith(async() => {
      await (window as unknown as { buildGrid(settings: unknown): Promise<void> }).buildGrid({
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
    await grid.buildGridWith(async(choices) => {
      await (window as unknown as { buildGrid(settings: unknown): Promise<void> }).buildGrid({
        data: [[null]],
        columns: [{
          editor: 'autocomplete',
          source: (_query: string, callback: (items: string[]) => void) => callback(choices),
          strict: true,
        }],
      });
    }, CHOICES);
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.highlightedOption()).toBe('yellow');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'yellow', inList: true },
    });
    expect(await list.listAria()).toEqual({ role: 'listbox', live: null, relevant: null });

    const labels = await list.optionLabels();
    const options = await list.optionAria();

    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every(label => CHOICES.includes(label))).toBe(true);
    expect(options).toEqual(labels.map(() => ({ role: 'option', setSize: null, posInSet: null })));
  });
});
