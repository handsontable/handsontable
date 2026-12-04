import { test, expect } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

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
    expect((await grid.fieldAria())?.controls).not.toBeNull();

    await expect.poll(() => list.highlightedOption()).toBe('red');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'red', inList: true },
    });
  });

  test('the list has the listbox role and each option its position in the source', async() => {
    await grid.buildGrid({
      data: DATA,
      columns: [{ editor: 'dropdown', source: CHOICES }],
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

  test('a function source leaves out the size and the position of each option', async() => {
    await grid.buildGridWith(async({ choices, data }) => {
      await (window as unknown as { buildGrid(settings: unknown): Promise<void> }).buildGrid({
        data,
        columns: [{
          editor: 'dropdown',
          source: (_query: string, callback: (items: string[]) => void) => callback(choices),
        }],
      });
    }, { choices: CHOICES, data: DATA });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.highlightedOption()).toBe('red');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'red', inList: true },
    });
    expect(await list.listAria()).toEqual({ role: 'listbox', live: null, relevant: null });

    const labels = await list.optionLabels();
    const options = await list.optionAria();

    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every(label => CHOICES.includes(label))).toBe(true);
    expect(options).toEqual(labels.map(() => ({ role: 'option', setSize: null, posInSet: null })));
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
