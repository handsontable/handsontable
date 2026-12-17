import { test, expect, THEMES_TAG } from '../fixtures/test';
import { AutocompleteEditorPlacementPage, type EditorBoxOffset } from '../fixtures/pages/AutocompleteEditorPlacementPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];
const CARS = [
  'Acura', 'Audi', 'BMW', 'Buick', 'Cadillac', 'Chevrolet', 'Chrysler', 'Citroen',
  'Dodge', 'Eagle', 'Ferrari', 'Ford', 'General Motors', 'GMC', 'Honda', 'Hummer',
  'Hyundai', 'Infiniti', 'Isuzu', 'Jaguar', 'Jeep', 'Kia', 'Lamborghini', 'Land Rover',
  'Lexus', 'Lincoln', 'Lotus', 'Mazda', 'Mercedes-Benz', 'Mercury', 'Mitsubishi',
  'Nissan', 'Oldsmobile', 'Peugeot', 'Pontiac', 'Porsche', 'Regal', 'Renault',
  'Saab', 'Saturn', 'Seat', 'Skoda', 'Subaru', 'Suzuki', 'Toyota', 'Volkswagen', 'Volvo',
];
const LONG_CHOICES = [
  'Short',
  'A very long dropdown option that far exceeds the column width',
  'AnotherVeryLongOptionWithoutAnySpaces',
];

/**
 * The slack a box read in the browser gets when it is compared with the edge of the viewport or of a grid,
 * or when it must sit on one side of a cell: a box edge is laid out on a fractional pixel on some themes.
 */
const EDGE_SLACK_PX = 2;

/**
 * The slack for the distance between the list and the cell it opens against, which the editor sets to
 * zero: the list touches the cell's edge, so a list a pixel off its cell is a misplaced list.
 */
const TOUCH_SLACK_PX = 0.5;

/**
 * A spreadsheet-like block of text: `A1`, `B1`, `A2`, ...
 *
 * @param {number} rows The row count.
 * @param {number} cols The column count.
 * @returns {string[][]} The data.
 */
function sheet(rows: number, cols: number): string[][] {
  return Array.from({ length: rows }, (_, row) => Array.from({ length: cols },
    (_cell, col) => `${String.fromCharCode(65 + col)}${row + 1}`));
}

const AT_CELL: EditorBoxOffset = { top: 0, left: 0 };

/**
 * The editor's box is laid over the cell it edits, and reaches one pixel before the cell's edge to cover the
 * gridline there, except where that edge has no gridline to cover: the first row, the first row of the bottom
 * overlay, the column next to the row headers, and the first column after the frozen columns. Every theme draws the
 * same offsets, so the cases below state them as literals.
 */
test.describe('autocomplete editor box over its cell', { tag: THEMES_TAG }, () => {
  let grid: AutocompleteEditorPlacementPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorPlacementPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor on the selected cell with a key and reads where its box stands against the cell.
   *
   * @param {string} key The key that opens the editor.
   * @returns {Promise<EditorBoxOffset>} The offsets.
   */
  async function openWith(key: string): Promise<EditorBoxOffset> {
    await grid.page.keyboard.press(key);
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    return grid.editorBoxOffset();
  }

  /**
   * Opens the editor on a cell, reads where its box stands, and closes it with Escape.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<EditorBoxOffset>} The offsets.
   */
  async function offsetOnCell(row: number, col: number): Promise<EditorBoxOffset> {
    await grid.selectCell(row, col);

    const offset = await openWith('Enter');

    await grid.page.keyboard.press('Escape');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);

    return offset;
  }

  /**
   * Walks down the first column the way a user does, with Enter to open the editor and Enter to commit it
   * and move to the next cell, and reads the offset of each editor.
   *
   * @param {number} first The row to start on.
   * @param {number} count How many editors to open.
   * @returns {Promise<EditorBoxOffset[]>} The offsets, top to bottom.
   */
  async function walkDown(first: number, count: number): Promise<EditorBoxOffset[]> {
    const offsets: EditorBoxOffset[] = [];

    await grid.selectCell(first, 0);

    for (let step = 0; step < count; step++) {
      offsets.push(await openWith('Enter'));
      await grid.page.keyboard.press('Enter');
      await expect.poll(() => grid.isEditorOpened()).toBe(false);
    }

    return offsets;
  }

  test('starts on the first cell', async() => {
    await grid.buildGrid({ editor: 'autocomplete', source: CHOICES });
    await grid.selectCell(0, 0);

    expect(await openWith('Enter')).toEqual(AT_CELL);
  });

  test('starts on the first cell when every header is selected', async({ page }) => {
    await grid.buildGrid({
      rowHeaders: true,
      colHeaders: true,
      columns: [{ editor: 'autocomplete', source: CHOICES }],
    });
    await grid.selectCell(0, 0);
    await page.keyboard.press('ControlOrMeta+a');

    expect(await openWith('F2')).toEqual(AT_CELL);
  });

  test('follows the rows of a grid with frozen top and bottom rows', async() => {
    // Room for the header and seven of the eight rows: the bottom overlay then sits apart from the master
    // table, so the cell the editor covers is the overlay's copy, not the master's hidden one.
    const height = await grid.measureGridHeight(7, true);

    await grid.buildGrid({
      data: sheet(8, 2),
      rowHeaders: true,
      colHeaders: true,
      fixedRowsTop: 3,
      fixedRowsBottom: 3,
      height,
      columns: [{ editor: 'autocomplete', source: CHOICES }, {}],
    }, { row: 0, col: 0 });

    // Rows 0 and 5 have no gridline above them: the first row of the grid, and the first row of the bottom
    // overlay.
    expect((await walkDown(0, 8)).map(({ top }) => top)).toEqual([0, -1, -1, -1, -1, 0, -1, -1]);
  });

  test('follows the rows of a grid with frozen rows when the first row of each overlay is hidden', async() => {
    await grid.buildGrid({
      data: sheet(8, 2),
      rowHeaders: true,
      colHeaders: true,
      fixedRowsTop: 3,
      fixedRowsBottom: 3,
      hiddenRows: { indicators: true, rows: [0, 5] },
      columns: [{ editor: 'autocomplete', source: CHOICES }, {}],
    }, { row: 1, col: 0 });

    // Row 1 is the first row drawn, and row 6 the first of the bottom overlay.
    expect((await walkDown(1, 6)).map(({ top }) => top)).toEqual([0, -1, -1, -1, 0, -1]);
  });

  test('follows the columns of a grid with frozen columns', async() => {
    await grid.buildGrid({
      data: sheet(2, 5),
      rowHeaders: true,
      colHeaders: true,
      fixedColumnsStart: 3,
      editor: 'autocomplete',
      source: CHOICES,
    });

    // Column 0 sits next to the row headers, and column 3 is the first one after the frozen columns: neither
    // has a gridline on its start side to cover.
    const lefts: number[] = [];

    for (let col = 0; col < 5; col++) {
      lefts.push((await offsetOnCell(0, col)).left);
    }

    expect(lefts).toEqual([0, -1, -1, 0, -1]);
  });

  test('follows the columns of a grid with frozen columns when the first column is hidden', async() => {
    await grid.buildGrid({
      data: sheet(2, 5),
      rowHeaders: true,
      colHeaders: true,
      fixedColumnsStart: 3,
      hiddenColumns: { indicators: true, columns: [0] },
      editor: 'autocomplete',
      source: CHOICES,
    }, { row: 0, col: 1 });

    // Column 1 is the first one drawn, next to the row headers.
    const lefts: number[] = [];

    for (let col = 1; col < 5; col++) {
      lefts.push((await offsetOnCell(0, col)).left);
    }

    expect(lefts).toEqual([0, -1, 0, -1]);
  });

  test('draws no focus outline on its input', async() => {
    await grid.buildGrid({ editor: 'autocomplete', source: CHOICES });
    await grid.selectCell(0, 0);
    await openWith('Enter');

    await expect(grid.combobox().input).toBeFocused();
    await expect(grid.combobox().input).toHaveCSS('outline-style', 'none');
  });
});

/**
 * How much of its list the editor shows: the rows `visibleRows` asks for, whole, with no scrollbar when every
 * choice fits, and the list as wide as the input unless `trimDropdown` is off.
 */
test.describe('autocomplete editor list size', { tag: THEMES_TAG }, () => {
  let grid: AutocompleteEditorPlacementPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorPlacementPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor on a cell with Enter and waits for the list to draw.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async function openList(row = 0, col = 0): Promise<void> {
    await grid.openEditor(row, col);
    await grid.combobox().expectOpen();
    await expect.poll(async() => (await grid.combobox().optionLabels()).length).toBeGreaterThan(0);
  }

  const SIZES = [
    { title: 'choices fit', choices: CHOICES.slice(0, 5), visibleRows: 5, extra: {} },
    { title: 'choices fit and trimDropdown is false', choices: CHOICES.slice(0, 5), visibleRows: 5,
      extra: { trimDropdown: false } },
    { title: 'choices fit and the grid is as tall as its rows', choices: CHOICES, visibleRows: CHOICES.length,
      extra: {}, height: 'auto' },
  ];

  for (const { title, choices, visibleRows, extra, height } of SIZES) {
    test(`shows every choice whole with no scrollbar when ${title}`, async() => {
      await grid.buildGrid({
        colWidths: 120,
        ...(height === undefined ? {} : { height }),
        columns: [{ editor: 'autocomplete', source: choices, visibleRows, ...extra }],
      });
      await openList();

      await expect.poll(async() => (await grid.combobox().geometry()).visibleOptions).toEqual(choices);
      expect(await grid.combobox().isScrollable()).toBe(false);
      expect((await grid.combobox().geometry()).overflowsHorizontally).toBe(false);
    });
  }

  for (const extra of [{}, { trimDropdown: false }]) {
    test(`shows as many choices as visibleRows asks for and scrolls the rest (${JSON.stringify(extra)})`, async() => {
      await grid.buildGrid({
        colWidths: 120,
        columns: [{ editor: 'autocomplete', source: CHOICES, visibleRows: 3, ...extra }],
      });
      await openList();

      await expect.poll(async() => (await grid.combobox().geometry()).visibleOptions).toEqual(CHOICES.slice(0, 3));
      expect(await grid.combobox().isScrollable()).toBe(true);
      expect((await grid.combobox().geometry()).overflowsHorizontally).toBe(false);
    });
  }

  test('opens no horizontal scrollbar on a list with a single choice', async() => {
    await grid.buildGrid({
      data: [['blue'], [], [], []],
      columns: [{ editor: 'autocomplete', source: CHOICES }],
    });
    await openList();

    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['blue']);
    expect((await grid.combobox().geometry()).overflowsHorizontally).toBe(false);
  });

  test('is as wide as the input', async() => {
    await grid.buildGrid({
      colWidths: [200],
      columns: [{ editor: 'autocomplete', source: CHOICES }],
    });
    await openList();

    const input = (await grid.combobox().input.boundingBox())!;

    // The list keeps a transparent border on each side, so it can be a few pixels narrower than the input.
    await expect.poll(async() => Math.abs((await grid.combobox().geometry()).box.width - input.width))
      .toBeLessThanOrEqual(EDGE_SLACK_PX);

    const { box, firstOptionWidth } = await grid.combobox().geometry();

    expect(firstOptionWidth).toBeLessThanOrEqual(box.width);
    expect(firstOptionWidth).toBeGreaterThan(box.width - 2 * EDGE_SLACK_PX - 2);
  });

  test('is wider than the input when trimDropdown is false and an option is long', async() => {
    await grid.buildGrid({
      colWidths: [200],
      trimDropdown: false,
      columns: [{ editor: 'autocomplete', source: LONG_CHOICES }],
    });
    await openList();

    const input = (await grid.combobox().input.boundingBox())!;

    await expect.poll(async() => (await grid.combobox().geometry()).firstOptionWidth).toBeGreaterThan(input.width);
  });

  test('is as wide as its longest choice when trimDropdown is false and that choice is not drawn yet', async({ page }) => {
    const longest = 'The longest choice of all, far wider than the column that holds it';
    const choices = Array.from({ length: 40 }, (_, index) => (index === 30 ? longest : `Choice ${index + 1}`));

    await grid.buildGrid({
      colWidths: [100],
      columns: [{ editor: 'autocomplete', source: choices, visibleRows: 10, trimDropdown: false }],
    });
    await openList();

    // The precondition: the list draws a window of the choices, and the longest one lies outside it.
    expect(await grid.combobox().optionLabels()).not.toContain(longest);

    const input = (await grid.combobox().input.boundingBox())!;

    await expect.poll(async() => (await grid.combobox().geometry()).box.width).toBeGreaterThan(input.width);

    // Move the current option down to the longest choice, which scrolls the list to draw it.
    for (let step = 0; step < 31; step++) {
      await page.keyboard.press('ArrowDown');
    }

    await expect.poll(() => grid.combobox().highlightedOption()).toBe(longest);
    await expect.poll(async() => {
      const room = await grid.currentOptionRoom();

      return room !== null && room.scrollWidth <= room.clientWidth;
    }).toBe(true);
    expect((await grid.combobox().geometry()).overflowsHorizontally).toBe(false);
  });

  test('is wider than the input and as tall as its matches when trimDropdown is false and the typed text matches again after it matched nothing', async({
    page,
  }) => {
    await grid.buildGrid({ columns: [{ type: 'autocomplete', trimDropdown: false, source: CHOICES }] });
    await openList();

    // The first query drew the list at its full size: ten of the twelve choices show.
    await expect.poll(async() => (await grid.combobox().geometry()).visibleOptions).toHaveLength(10);

    const full = (await grid.combobox().geometry()).box.height;

    await page.keyboard.type('ab');
    await expect(grid.combobox().input).toHaveValue('ab');
    await grid.combobox().expectClosed();

    await page.keyboard.press('Backspace');
    await expect(grid.combobox().input).toHaveValue('a');
    await grid.combobox().expectOpen();

    const input = (await grid.combobox().input.boundingBox())!;

    // The list is drawn again for the four choices that hold an `a`, and sized for them: a box that kept
    // the size of the list before the empty answer would leave empty room under the last option.
    await expect.poll(async() => (await grid.combobox().geometry()).visibleOptions)
      .toEqual(['orange', 'gray', 'black', 'cyan']);
    await expect.poll(async() => (await grid.combobox().geometry()).box.height).toBeLessThan(full);
    await expect.poll(async() => (await grid.combobox().geometry()).box.width).toBeGreaterThan(input.width);
  });

  // The list is laid out against the viewport, not the grid. A viewport that cannot hold the twelve choices
  // on either side of the cell cuts the list to the options that fit whole, and the rest is reached by
  // scrolling the list.
  for (const row of [2, 6]) {
    test(`cuts the list to whole options that fit the viewport when it opens from row ${row} of a grid shorter than the list`, async({
      page,
    }) => {
      const rowHeight = await grid.measureRowHeight();
      const viewport = { width: page.viewportSize()!.width, height: Math.round(rowHeight * 10) };

      await page.setViewportSize(viewport);
      await grid.buildGrid({
        data: sheet(30, 30).map(cells => cells.map(() => '')),
        editor: 'autocomplete',
        source: CHOICES,
        visibleRows: 20,
        width: 400,
        // Nine rows of the theme, so the grid is shorter than its list on every theme.
        height: rowHeight * 9,
      });
      await openList(row, 0);

      // Neither side of the cell has room for twelve rows in ten rows of viewport, so the list shows as many
      // whole options as the room on its side of the cell holds: the count of shown options minus that many.
      await expect.poll(async() => {
        const { box, visibleOptions, optionPitch } = await grid.combobox().geometry();
        const { room } = await grid.listRoom(box);

        return visibleOptions.length - Math.floor(room / optionPitch);
      }).toBe(0);

      const { box, visibleOptions } = await grid.combobox().geometry();

      expect(visibleOptions.length).toBeGreaterThan(1);
      expect(visibleOptions.length).toBeLessThan(CHOICES.length);
      expect(visibleOptions).toEqual(CHOICES.slice(0, visibleOptions.length));
      expect(await grid.combobox().isScrollable()).toBe(true);
      expect(box.top).toBeGreaterThanOrEqual(-EDGE_SLACK_PX);
      expect(box.bottom).toBeLessThanOrEqual(viewport.height + EDGE_SLACK_PX);
      expect((await grid.combobox().geometry()).overflowsHorizontally).toBe(false);
    });
  }

  test('draws the end of a long source when the list is moved down to it', async({ page }) => {
    await grid.buildGrid({ columns: [{ type: 'autocomplete', source: CARS }] });
    await openList();

    const list = grid.combobox();

    await expect.poll(async() => (await list.optionLabels())[0]).toBe('Acura');

    for (let step = 0; step < CARS.length; step++) {
      await page.keyboard.press('ArrowDown');
    }

    await expect.poll(() => list.highlightedOption()).toBe('Volvo');
    // The last option is on screen, and the list leaves no empty space below it.
    await expect.poll(async() => (await list.geometry()).visibleOptions.at(-1)).toBe('Volvo');
  });
});

/**
 * Where the list opens: below the cell, even past the edge of a grid that is shorter than the list, and above or
 * to the side of it only when the viewport has no room for it there. A list that narrows after a typed key is
 * placed again.
 */
test.describe('autocomplete editor list placement', { tag: THEMES_TAG }, () => {
  let grid: AutocompleteEditorPlacementPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new AutocompleteEditorPlacementPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor on a cell and waits for the list to draw.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async function openList(row: number, col: number): Promise<void> {
    await grid.openEditor(row, col);
    await grid.combobox().expectOpen();
    await expect.poll(async() => (await grid.combobox().optionLabels()).length).toBeGreaterThan(0);
  }

  /**
   * The list and the edited cell, read together.
   *
   * @returns {Promise<{ list: { top: number, bottom: number, left: number, right: number }, cell: { top: number, bottom: number, left: number, right: number } }>} The boxes.
   */
  async function boxes() {
    return { list: (await grid.combobox().geometry()).box, cell: await grid.editedCellBox() };
  }

  /**
   * Builds a grid of empty cells in the plain host.
   *
   * @param {number} rows The row count.
   * @param {number} cols The column count.
   * @param {Record<string, unknown>} settings More settings.
   */
  async function buildEmpty(rows: number, cols: number, settings: Record<string, unknown>): Promise<void> {
    await grid.buildGrid({
      data: sheet(rows, cols).map(cells => cells.map(() => '')),
      editor: 'autocomplete',
      source: CHOICES,
      ...settings,
    });
  }

  test('opens below the cell and past the bottom edge of a grid that is shorter than the list', async() => {
    await buildEmpty(30, 30, { width: 400, height: (await grid.measureRowHeight()) * 9 });
    await openList(6, 0);

    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return Math.abs(list.top - cell.bottom) <= TOUCH_SLACK_PX;
    }).toBe(true);

    const { list, cell } = await boxes();
    const root = (await grid.gridScope.getByTestId('grid').boundingBox())!;

    expect(list.bottom).toBeGreaterThan(root.y + root.height);
    expect(Math.abs(list.left - cell.left)).toBeLessThanOrEqual(TOUCH_SLACK_PX);
  });

  test('stays below the cell and shrinks to the choices that match when the typed text narrows the list', async({
    page,
  }) => {
    await buildEmpty(30, 5, { width: 400, height: (await grid.measureRowHeight()) * 9 });
    await openList(5, 0);

    await page.keyboard.type('r');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['red', 'orange', 'green', 'gray', 'purple']);

    const wide = await boxes();

    expect(Math.abs(wide.list.top - wide.cell.bottom)).toBeLessThanOrEqual(TOUCH_SLACK_PX);

    await page.keyboard.type('e');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['red', 'green']);

    const narrow = await boxes();

    expect(Math.abs(narrow.list.top - narrow.cell.bottom)).toBeLessThanOrEqual(TOUCH_SLACK_PX);
    expect(narrow.list.bottom - narrow.list.top).toBeLessThan(wide.list.bottom - wide.list.top);
  });

  test('opens above a cell near the bottom of the viewport, and below it once the list is short enough', async({
    page,
  }) => {
    await buildEmpty(40, 30, {});
    await openList(await grid.rowAboveViewportBottom(4), 0);

    // Five matching choices need more room than four rows leave below the cell.
    await page.keyboard.type('r');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['red', 'orange', 'green', 'gray', 'purple']);
    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return list.bottom <= cell.top + EDGE_SLACK_PX;
    }).toBe(true);

    // Two matching choices fit.
    await page.keyboard.type('e');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['red', 'green']);
    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return list.top >= cell.bottom - EDGE_SLACK_PX;
    }).toBe(true);
  });

  test('opens above a cell near the bottom of the viewport when no room is left below it', async() => {
    await buildEmpty(40, 30, {});
    await openList(await grid.rowAboveViewportBottom(4), 0);

    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return list.bottom <= cell.top + EDGE_SLACK_PX;
    }).toBe(true);
  });

  test('opens above and below a cell of a page scrolled to its end as the typed text narrows the list', async({
    page,
  }) => {
    await buildEmpty(100, 30, {});
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(grid.cell(96, 0)).toBeInViewport();
    await openList(96, 0);

    await page.keyboard.type('r');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['red', 'orange', 'green', 'gray', 'purple']);
    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return list.bottom <= cell.top + EDGE_SLACK_PX;
    }).toBe(true);

    await page.keyboard.type('e');
    await expect.poll(() => grid.combobox().optionLabels()).toEqual(['red', 'green']);
    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return list.top >= cell.bottom - EDGE_SLACK_PX;
    }).toBe(true);
  });

  test('opens to the left of a cell in the last column of a sized grid when its long list does not fit on the right', async() => {
    await buildEmpty(5, 3, {
      source: LONG_CHOICES,
      trimDropdown: false,
      width: 400,
      height: 200,
      stretchH: 'all',
    });
    await openList(0, 2);

    const root = (await grid.gridScope.getByTestId('grid').boundingBox())!;

    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return list.left < cell.left && list.right <= root.x + root.width + EDGE_SLACK_PX;
    }).toBe(true);
  });

  test('keeps a long list on the viewport when its cell is in the last column of a page scrolled to the right', async({
    page,
  }) => {
    await buildEmpty(5, 30, { source: LONG_CHOICES, trimDropdown: false, colWidths: 100 });
    await page.evaluate(() => window.scrollTo(document.documentElement.scrollWidth, 0));
    await expect(grid.cell(1, 29)).toBeInViewport();
    await openList(1, 29);

    const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);

    await expect.poll(async() => (await boxes()).list.right).toBeLessThanOrEqual(viewportWidth + EDGE_SLACK_PX);
  });

  test('keeps opening to the left of the cell after the typed text narrows the list', async({ page }) => {
    await buildEmpty(5, 3, {
      source: ['Short', 'A very long dropdown option that far exceeds the column width'],
      trimDropdown: false,
      width: 400,
      height: 200,
      stretchH: 'all',
    });
    await openList(0, 2);

    const root = (await grid.gridScope.getByTestId('grid').boundingBox())!;

    // Both choices are listed, and the long one decides the side.
    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return list.left < cell.left && list.right <= root.x + root.width + EDGE_SLACK_PX;
    }).toBe(true);

    // Only the long choice has an 'a', so it is the one that stays.
    await page.keyboard.type('a');
    await expect.poll(async() => (await grid.combobox().optionLabels()).length).toBe(1);
    await expect.poll(async() => {
      const { list, cell } = await boxes();

      return list.left < cell.left && list.right <= root.x + root.width + EDGE_SLACK_PX;
    }).toBe(true);
  });
});
