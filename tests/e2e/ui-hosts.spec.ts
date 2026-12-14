import { test, expect, BUNDLES_TAG } from '../fixtures/test';
import { UI_HOSTS, UiHostPage, type UiHostWindow } from '../fixtures/pages/UiHostPage';
import { type ComboboxGeometry, readActiveEditorReferences } from '../fixtures/pages/ComboboxPage';

const FRUITS = ['Apple', 'Banana', 'Cherry'];
const CODES = ['Alpha', 'Alfa', 'Alto'];

/**
 * The grid every test builds: a text column, a second text column, and an autocomplete column whose
 * first cell is empty, so its list opens with every choice.
 */
const SETTINGS = {
  data: FRUITS.map((fruit, row) => [fruit, `x${row}`, row === 0 ? '' : CODES[row]]),
  colHeaders: ['Fruit', 'Letter', 'Code'],
  rowHeaders: true,
  columns: [{}, {}, { type: 'autocomplete', source: CODES, strict: false }],
};

for (const host of UI_HOSTS) {
  test.describe(`menus and lists in the ${host} host`, { tag: BUNDLES_TAG }, () => {
    let grid: UiHostPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new UiHostPage(page, host, theme, bundle);
      await grid.goto();
    });

    test.afterEach(async() => {
      await grid.expectNoViolations();
    });

    test('the context menu lists its items and inserts a row', async() => {
      await grid.buildGrid({ ...SETTINGS, contextMenu: true });

      const menu = await grid.openContextMenu(0, 0);

      await expect.poll(() => menu.itemLabels()).toEqual(expect.arrayContaining(['Insert row above', 'Remove row']));

      await menu.clickItem('Insert row above');
      await menu.expectClosed();

      await expect(grid.columnCells(0)).toHaveCount(4);
      await expect(grid.cell(0, 0)).toHaveText('');
      await expect(grid.cell(1, 0)).toHaveText('Apple');
    });

    test('the context menu runs an item from the keyboard', async({ page }) => {
      await grid.buildGrid({ ...SETTINGS, contextMenu: true });

      const menu = await grid.openContextMenuWithKeyboard(0, 0);

      await expect.poll(() => menu.highlightedItem()).toBe('Insert row above');
      await page.keyboard.press('Enter');
      await menu.expectClosed();

      await expect(grid.columnCells(0)).toHaveCount(4);
      await expect(grid.cell(1, 0)).toHaveText('Apple');
    });

    test('the Filters panel filters the column by value', async() => {
      await grid.buildGrid({ ...SETTINGS, dropdownMenu: true, filters: true });
      await grid.openColumnMenu(0);

      const panel = grid.filterPanel();

      await panel.expectOpen();
      await expect.poll(() => panel.valueLabels()).toEqual(FRUITS);

      await panel.toggleValue('Banana');
      await panel.expectValueChecked('Banana', false);
      await panel.ok();

      await expect(grid.columnCells(0)).toHaveText(['Apple', 'Cherry']);
    });

    test('the Filters panel sets a condition in its own select after the other list was open', async({ page }) => {
      await grid.buildGrid({ ...SETTINGS, dropdownMenu: true, filters: true });
      await grid.openColumnMenu(0);

      const panel = grid.filterPanel();

      await panel.expectOpen();
      await panel.chooseCondition(1, 'Is empty');
      await expect.poll(() => panel.conditionOptions(2)).toContain('Is not empty');

      await page.keyboard.press('Escape');
      await panel.expectConditionListClosed(2);
      await panel.chooseCondition(1, 'Is not empty');

      await panel.expectCondition(1, 'Is not empty');
      await panel.expectCondition(2, 'None');
    });

    test('the autocomplete list writes the picked option into the cell', async() => {
      await grid.buildGrid(SETTINGS);
      await grid.openEditor(0, 2);

      const list = grid.combobox();

      await list.expectOpen();
      await expect.poll(() => list.optionLabels()).toEqual(CODES);
      expect(await list.references()).toMatchObject({ controls: { role: 'listbox', isList: true } });

      await list.pickOption('Alto');

      await expect.poll(() => grid.cellText(0, 2)).toBe('Alto');
    });

    test('a grid built from settings that hold a function opens the list its source callback fills', async({ page }) => {
      await grid.buildGridWith(async(codes) => {
        await (window as unknown as UiHostWindow).buildGrid({
          data: [['']],
          columns: [{
            type: 'autocomplete',
            source(_query: string, process: (choices: string[]) => void) {
              process(codes);
            },
          }],
        });
      }, CODES);
      await grid.selectCell(0, 0);
      await page.keyboard.press('Enter');

      const list = grid.combobox();

      await list.expectOpen();
      await expect.poll(() => list.optionLabels()).toEqual(CODES);
    });
  });
}

const CARS = [
  ['BMW', 'Germany', 'Sedan'],
  ['Fiat', 'Italy', 'Hatchback'],
  ['Saab', 'Sweden', 'Sedan'],
];

test.describe('every page object method in the plain host', { tag: BUNDLES_TAG }, () => {
  let grid: UiHostPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new UiHostPage(page, 'plain', theme, bundle);
    await grid.goto();
  });

  test('a context menu reads its separators, item state and submenu', async() => {
    await grid.buildGrid({ ...SETTINGS, contextMenu: true });

    const menu = await grid.openContextMenu(0, 0);

    expect(await menu.separatorCount()).toBeGreaterThan(0);
    expect(await menu.elementsFromAnotherRealm()).toBe(0);
    expect(await menu.itemState('Read only')).toEqual({
      role: 'menuitemcheckbox',
      disabled: false,
      checked: false,
      ariaLabel: 'Read only',
    });

    const alignment = await menu.hoverItem('Alignment');

    await expect.poll(() => alignment.itemLabels()).toEqual(expect.arrayContaining(['Left', 'Center', 'Right']));
    expect((await menu.submenu('Alignment')).submenuName).toBe('Alignment');
  });

  test('the column menu lists its items without the Filters panel rows', async() => {
    await grid.buildGrid({ ...SETTINGS, dropdownMenu: true, filters: true });

    const menu = await grid.openColumnMenu(0);

    await expect.poll(() => menu.itemLabels()).toEqual(expect.arrayContaining(['Clear column', 'Read only']));
    expect((await menu.itemLabels()).filter(label => /^Filter by/.test(label))).toEqual([]);
  });

  test('the sheets bar menu lists the actions of a tab', async() => {
    await grid.buildGrid({
      sheetsBar: {
        sheets: [{ name: 'One', data: [['a']] }, { name: 'Two', data: [['b']] }],
        activeSheet: 0,
      },
    });

    const menu = await grid.openSheetTabMenu();

    await expect.poll(() => menu.itemLabels()).toEqual(expect.arrayContaining(['Rename', 'Delete']));
  });

  test('the Filters panel sets two conditions with an operator, then cancels', async() => {
    await grid.buildGrid({ ...SETTINGS, dropdownMenu: true, filters: true });
    await grid.openColumnMenu(0);

    const panel = grid.filterPanel();

    await panel.expectOpen();
    await panel.chooseCondition(1, 'Contains');
    await panel.fillCondition(1, 'an');
    await expect(panel.conditionInput(1)).toHaveValue('an');

    expect(await panel.operator()).toBe('conjunction');
    await panel.setOperator('disjunction');
    expect(await panel.operator()).toBe('disjunction');

    await panel.cancel();

    await expect(grid.columnCells(0)).toHaveText(FRUITS);
  });

  test('the Filters value list searches, clears and selects every value', async() => {
    await grid.buildGrid({ ...SETTINGS, dropdownMenu: true, filters: true });
    await grid.openColumnMenu(0);

    const panel = grid.filterPanel();

    await panel.expectOpen();
    await panel.searchValues('an');
    await expect.poll(() => panel.valueLabels()).toEqual(['Banana']);
    await panel.searchValues('');
    await expect.poll(() => panel.valueLabels()).toEqual(FRUITS);

    await panel.clearValues();
    await panel.expectValueChecked('Apple', false);
    expect(await panel.isValueChecked('Cherry')).toBe(false);

    await panel.selectAllValues();
    await panel.expectValueChecked('Apple', true);
    await panel.ok();

    await expect(grid.columnCells(0)).toHaveText(FRUITS);
  });

  test('a list of several columns reads, highlights and picks an option by its whole row', async({ page }) => {
    await grid.buildGrid({
      data: [['', 'x']],
      columns: [{ type: 'handsontable', handsontable: { data: CARS, autoColumnSize: true } }, {}],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect(list.input).toBeFocused();
    await expect.poll(() => list.optionLabels()).toEqual(CARS.map(row => row.join('\t')));

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => list.highlightedOption()).toBe(CARS[0].join('\t'));

    await list.pickOption(CARS[1].join('\t'));

    await expect.poll(() => grid.cellText(0, 0)).toBe('Fiat');
  });

  test('the list exposes its references, its own attributes and each option\'s position', async({ page }) => {
    await grid.buildGrid({
      data: [['']],
      columns: [{ type: 'autocomplete', source: ['Alpha', 'Alfa', 'Alto'] }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    // The list is drawn by a query the editor defers: a key pressed before it ran is lost, so the key
    // waits for the drawn options, and each read after it is polled.
    await expect.poll(() => list.optionLabels()).toEqual(['Alpha', 'Alfa', 'Alto']);
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => list.highlightedOption()).toBe('Alpha');
    expect(await list.highlightedOptions()).toEqual(['Alpha']);
    expect(await list.renderedHighlightedOption()).toBe('Alpha');

    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'Alpha', inList: true },
    });
    expect(await list.listAria()).toEqual({ role: 'listbox', live: null, relevant: null });
    // A list that draws every option needs no set size: the options of a windowed list carry it (below).
    await expect.poll(() => list.optionAria()).toEqual(['Alpha', 'Alfa', 'Alto'].map(label => ({
      label,
      id: expect.any(String),
      role: 'option',
      selected: label === 'Alpha',
      setSize: null,
      posInSet: null,
    })));
    expect(new Set((await list.optionAria()).map(option => option.id)).size).toBe(3);

    // The same references, read from the active editor's own field instead of a shown holder.
    await expect.poll(() => readActiveEditorReferences(page)).toMatchObject({
      controls: { role: 'listbox', isList: true },
      activeDescendant: { role: 'option', selected: 'true', label: 'Alpha', inList: true },
      activeIsHighlighted: true,
    });
  });

  test('the list is read by what it draws, exposes, marks and measures', async({ page }) => {
    await grid.buildGrid({
      data: [['']],
      columns: [{ type: 'autocomplete', source: CODES, visibleRows: 2 }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await page.keyboard.type('Al');
    await expect.poll(() => list.markedOptions()).toEqual([
      { label: 'Alpha', marks: ['Al'] },
      { label: 'Alfa', marks: ['Al'] },
      { label: 'Alto', marks: ['Al'] },
    ]);

    expect(await list.isDisplayed()).toBe(true);
    expect(await list.displayedListCount()).toBe(1);
    expect(await list.renderedOptionLabels()).toEqual(CODES);
    expect(await list.highlightedOptions()).toEqual([]);
    expect(await list.renderedHighlightedOption()).toBeNull();
    expect(await list.hasFocus()).toBe(false);
    const names = await list.ariaAttributeNames();

    expect(Object.keys(names)).toEqual(['input', 'list', 'options']);
    expect(names.input).toEqual(expect.arrayContaining(['aria-expanded', 'aria-controls', 'aria-label']));
    expect(names.list).toContain('aria-label');
    expect(names.options).toContain('aria-selected');
    expect(await list.exposedNonOptionCount()).toBe(0);
    expect(await list.focusableElements()).toEqual([]);

    await list.expectOptionVisible('Alpha');
    await list.expectOptionHidden('Missing');
    await list.hoverOption('Alfa');
    await list.hoverList();
    expect((await list.optionScreenshot('Alfa')).length).toBeGreaterThan(0);

    expect((await list.listBox())?.height).toBeGreaterThan(0);
    expect((await list.firstOptionBox())?.height).toBeGreaterThan(0);
    expect(await list.listHeight()).toBeGreaterThan(0);
    await expect.poll(async() => ((await list.isScrollable()) ? 'scrolls' : 'fits')).toBe('scrolls');
    expect(await list.optionVisibleHeight('Alpha')).toBeGreaterThan(0);

    // A step that leaves the list alone counts no redraw. The typed character below is the positive
    // control: it narrows the list to one option, which redraws it, and a second read keeps the count.
    await list.watchRedraws();
    expect(await list.redrawCount()).toBe(0);

    await page.keyboard.type('p');
    await expect.poll(() => list.optionLabels()).toEqual(['Alpha']);

    const redraws = await list.redrawCount();

    expect(redraws).toBeGreaterThan(0);
    expect(await list.redrawCount()).toBeGreaterThanOrEqual(redraws);
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('a tap on an option picks it', async() => {
      await grid.buildGrid({
        data: [['']],
        columns: [{ type: 'autocomplete', source: CODES }],
      });
      await grid.openEditor(0, 0);

      const list = grid.combobox();

      await list.expectOpen();
      await list.tapOption('Alfa');

      await expect.poll(() => grid.cellText(0, 0)).toBe('Alfa');
    });
  });

  // leg-declarations: ignore geometry-helper -- the fixture fixes `visibleRows`, so the whole-option count is 3 on every theme
  test('a list longer than its box reports how it fits and scrolls with the wheel', async() => {
    const choices = Array.from({ length: 12 }, (_, index) => `Choice ${index + 1}`);

    await grid.buildGrid({
      data: [['']],
      columns: [{ type: 'dropdown', source: choices, visibleRows: 3 }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.listFit()).toEqual({
      wholeOptions: 3,
      slack: 0,
      scrollsVertically: true,
      scrollsHorizontally: false,
    });

    expect(await list.listContentWidth()).toBeGreaterThan(0);
    // The value depends on the launch (a headless one draws no scrollbar), so only the read is checked.
    expect(await list.listScrollbarWidth()).toBeGreaterThanOrEqual(0);

    // The options of a windowed list name their place in the whole list.
    await expect.poll(async() => (await list.optionAria()).slice(0, 2)).toMatchObject([
      { label: 'Choice 1', setSize: '12', posInSet: '1' },
      { label: 'Choice 2', setSize: '12', posInSet: '2' },
    ]);

    // The list draws a few options past the box, so the wheel is answered when the drawn range moves: an
    // option that was not drawn is drawn after it.
    const before = await list.optionLabels();

    await list.scrollListBy(80);
    expect((await list.optionLabels()).filter(label => !before.includes(label))).not.toEqual([]);
  });

  test('a list option written as markup reads as its elements', async() => {
    await grid.buildGrid({
      data: [['']],
      columns: [{ type: 'dropdown', source: ['<b>one <span>two</span></b>', 'three'], allowHtml: true }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.optionElementTags()).toEqual([['b', 'span'], []]);
  });

  test('picking an option whose label matches two rows fails', async() => {
    await grid.buildGrid({
      data: [['']],
      columns: [{ type: 'handsontable', handsontable: { data: [['Same'], ['Same']] } }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect(list.pickOption('Same')).rejects.toThrow('found 2');
  });

  test('the list reads its hover, its marked phrase and whether it scrolls', async({ page }) => {
    await grid.buildGrid({
      data: [['']],
      columns: [{ type: 'autocomplete', source: ['Alpha', 'Alfa', 'Alto'], visibleRows: 2 }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await page.keyboard.type('al');
    await expect.poll(() => list.matchHighlights()).toEqual([['Al'], ['Al'], ['Al']]);
    await expect.poll(async() => ((await list.isScrollable()) ? 'scrolls' : 'fits')).toBe('scrolls');

    // The pointer rests off the list, so no option is hovered until `hoverOption()` moves it over one. A
    // hover paints the option and moves no highlight, which belongs to the keys.
    expect(await list.hoveredOption()).toBeNull();
    await list.hoverOption('Alfa');
    await expect.poll(() => list.hoveredOption()).toBe('Alfa');
    expect(await list.highlightedOption()).toBeNull();
  });

  test('the list reads its box, its first option and the options it shows whole', async() => {
    await grid.buildGrid({
      data: [['']],
      columns: [{ type: 'autocomplete', source: ['Alpha', 'Alfa', 'Alto', 'Alder'], visibleRows: 2 }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();

    let geometry!: ComboboxGeometry;

    await expect.poll(async() => {
      geometry = await list.geometry();

      return geometry.visibleOptions;
    }).toEqual(['Alpha', 'Alfa']);

    // The options shown whole are the first drawn ones, and the box is as wide as the option it holds.
    expect((await list.optionLabels()).slice(0, geometry.visibleOptions.length)).toEqual(geometry.visibleOptions);
    expect(geometry.firstOptionWidth).toBeGreaterThan(0);
    expect(geometry.box.width).toBeGreaterThanOrEqual(geometry.firstOptionWidth);
    expect(geometry.overflowsHorizontally ? 'overflows' : 'fits').toBe('fits');
  });

  test('a list that turns the ARIA tags off exposes no role, name or state', async({ page }) => {
    await grid.buildGrid({
      ariaTags: false,
      data: [['']],
      columns: [{ type: 'autocomplete', source: ['Alpha', 'Alfa'] }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(() => list.optionLabels()).toEqual(['Alpha', 'Alfa']);
    await page.keyboard.press('ArrowDown');

    // The keys still reach the first option, which the editor marks without ARIA.
    await expect.poll(() => list.highlightedOption()).toBe('Alpha');
    expect(await list.ariaAttributeNames()).toEqual({ input: [], list: [], options: [] });
    expect(await list.listAria()).toEqual({ role: null, live: null, relevant: null });
    expect((await list.optionAria()).map(option => ({ role: option.role, selected: option.selected }))).toEqual([
      { role: null, selected: false },
      { role: null, selected: false },
    ]);
  });

  test('the nested grid of a handsontable editor is read by the same methods', async({ page }) => {
    const cars = Array.from({ length: 30 }, (_, index) => [`Car ${index + 1}`]);

    await grid.buildGrid({
      data: [['']],
      columns: [{ type: 'handsontable', handsontable: { data: cars, autoColumnSize: true } }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expect.poll(async() => (await list.optionLabels()).slice(0, 3)).toEqual(['Car 1', 'Car 2', 'Car 3']);
    expect(await list.isDisplayed()).toBe(true);
    expect(await list.displayedListCount()).toBe(1);
    expect(await list.renderedOptionLabels()).toEqual(await list.optionLabels());
    expect(await list.hasFocus()).toBe(false);
    expect(await list.highlightedOptions()).toEqual([]);
    expect(await list.renderedHighlightedOption()).toBeNull();

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => list.highlightedOption()).toBe('Car 1');
    expect(await list.highlightedOptions()).toEqual(['Car 1']);
    expect(await list.renderedHighlightedOption()).toBe('Car 1');

    // The nested grid is a grid for the accessibility tree: the references name its root and a grid cell, and
    // it exposes table nodes besides its options, where a semantic list exposes none.
    await expect.poll(() => list.references()).toEqual({
      controls: { role: 'grid', isList: true },
      activeDescendant: { role: 'gridcell', selected: 'true', label: 'Car 1', inList: true },
    });
    expect((await list.listAria()).role).toBe('grid');
    expect((await list.optionAria())[0]).toMatchObject({ label: 'Car 1', role: 'gridcell', selected: true });
    expect(await list.exposedNonOptionCount()).toBeGreaterThan(0);
    expect(await list.focusableElements()).toEqual([]);
    expect(Object.keys(await list.ariaAttributeNames())).toEqual(['input', 'list', 'options']);
    await expect.poll(() => readActiveEditorReferences(page)).toMatchObject({
      controls: { role: 'grid', isList: true },
      activeDescendant: { role: 'gridcell', label: 'Car 1', inList: true },
      activeIsHighlighted: true,
    });

    expect(await list.markedOptions()).toEqual(expect.arrayContaining([{ label: 'Car 1', marks: [] }]));
    expect((await list.matchHighlights())[0]).toEqual([]);
    expect((await list.optionElementTags())[0]).toEqual([]);

    await list.expectOptionVisible('Car 1');
    await list.expectOptionHidden('Car 30');
    expect(await list.hoveredOption()).toBeNull();
    await list.hoverOption('Car 2');
    await expect.poll(() => list.hoveredOption()).toBe('Car 2');
    expect(await list.highlightedOption()).toBe('Car 1');
    await list.hoverList();
    expect((await list.optionScreenshot('Car 2')).length).toBeGreaterThan(0);
    expect(await list.optionVisibleHeight('Car 1')).toBeGreaterThan(0);

    expect((await list.listBox())?.height).toBeGreaterThan(0);
    expect((await list.firstOptionBox())?.height).toBeGreaterThan(0);
    expect(await list.listHeight()).toBeGreaterThan(0);
    expect(await list.listContentWidth()).toBeGreaterThan(0);
    expect(await list.listScrollbarWidth()).toBeGreaterThanOrEqual(0);
    await expect.poll(async() => ((await list.isScrollable()) ? 'scrolls' : 'fits')).toBe('scrolls');

    const { visibleOptions, firstOptionWidth } = await list.geometry();

    expect(visibleOptions.length).toBeGreaterThan(0);
    expect(visibleOptions[0]).toBe('Car 1');
    expect(firstOptionWidth).toBeGreaterThan(0);

    const fit = await list.listFit();

    expect(fit.wholeOptions).toBeGreaterThan(0);

    await list.watchRedraws();
    expect(await list.redrawCount()).toBe(0);
    await list.scrollListBy(400);
    await expect.poll(() => list.redrawCount()).toBeGreaterThan(0);
    expect((await list.optionLabels())[0]).not.toBe('Car 1');

    await list.pickOption((await list.optionLabels())[0]);
    await expect.poll(() => grid.cellText(0, 0)).toMatch(/^Car \d+$/);
  });

  test('the grid reads its cell meta, and waits for the first cell a hidden first row leaves', async() => {
    await grid.buildGrid({
      ...SETTINGS,
      hiddenRows: { rows: [0] },
      columns: [{ readOnly: true }, {}, {}],
    }, { row: 1, col: 0 });

    expect(await grid.cellMeta(0, 0, 'readOnly')).toBe(true);
    expect(await grid.cellMeta(0, 1, 'readOnly')).toBeFalsy();
    await expect(grid.cell(1, 0)).toBeVisible();
  });

  test('a cell selected without handing the grid the keyboard is highlighted and ignores the arrow keys', async({ page }) => {
    await grid.buildGrid(SETTINGS);
    await grid.selectCellWithoutListening(0, 1);

    await expect(grid.cell(0, 1)).toHaveClass(/current/);

    // The grid does not listen, so the key moves nothing. Positive control: the same selection through
    // `selectCell()` hands the grid the keyboard, and the same key moves the highlight.
    await page.keyboard.press('ArrowDown');
    await expect(grid.cell(0, 1)).toHaveClass(/current/);

    await grid.selectCell(0, 1);
    await page.keyboard.press('ArrowDown');
    await expect(grid.cell(1, 1)).toHaveClass(/current/);
    await expect(grid.cell(0, 1)).not.toHaveClass(/current/);
  });
});
