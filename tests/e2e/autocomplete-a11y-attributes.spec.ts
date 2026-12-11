import { test, expect } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';
import { type UiHostWindow } from '../fixtures/pages/UiHostPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

/**
 * Fewer rows than choices, so the list scrolls and is windowed: only a windowed list draws the size of the whole
 * list and the position of each option (`aria-setsize`, `aria-posinset`). A list that draws every choice leaves
 * both out, because the options in the tree are the whole set.
 */
const VISIBLE_ROWS = 5;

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
    await expect.poll(() => list.highlightedOption()).toBe('yellow');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'yellow', inList: true },
    });
  });

  test('the list has the listbox role and each option its position in the list', async() => {
    await grid.buildGrid({
      data: [[null]],
      columns: [{ editor: 'autocomplete', source: CHOICES, strict: true, visibleRows: VISIBLE_ROWS }],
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

    // The precondition: the list is windowed, so the drawn options are a prefix of the choices.
    await expect.poll(async() => {
      const drawn = (await list.optionAria()).length;

      return drawn > 0 && drawn < CHOICES.length;
    }).toBe(true);

    const options = await list.optionAria();

    expect(options).toEqual(CHOICES.slice(0, options.length).map((label, index) => ({
      label,
      id: expect.any(String),
      role: 'option',
      selected: label === 'yellow',
      setSize: `${CHOICES.length}`,
      posInSet: `${index + 1}`,
    })));
    expect(new Set(options.map(option => option.id)).size).toBe(options.length);
  });

  test('a function source gives each option of a windowed list its size and position too', async() => {
    await grid.buildGridWith(async({ choices, visibleRows }) => {
      await (window as unknown as UiHostWindow).buildGrid({
        data: [[null]],
        columns: [{
          editor: 'autocomplete',
          source: (_query: string, callback: (items: string[]) => void) => callback(choices),
          strict: true,
          visibleRows,
        }],
      });
    }, { choices: CHOICES, visibleRows: VISIBLE_ROWS });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.highlightedOption()).toBe('yellow');
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'yellow', inList: true },
    });
    expect(await list.listAria()).toEqual({ role: 'listbox', live: null, relevant: null });

    // The precondition: the list is windowed, so the drawn options are a prefix of the choices.
    await expect.poll(async() => {
      const drawn = (await list.optionAria()).length;

      return drawn > 0 && drawn < CHOICES.length;
    }).toBe(true);

    const options = await list.optionAria();

    // The list is windowed whatever the source is, so the size counts the choices the list holds, which is the
    // number the function answered with.
    expect(options).toEqual(CHOICES.slice(0, options.length).map((label, index) => ({
      label,
      id: expect.any(String),
      role: 'option',
      selected: label === 'yellow',
      setSize: `${CHOICES.length}`,
      posInSet: `${index + 1}`,
    })));
    expect(new Set(options.map(option => option.id)).size).toBe(options.length);
  });
});
