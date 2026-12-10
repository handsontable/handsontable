import {
  getLeadingSegment,
  drawsSpanningCell,
  getRowBand,
  hasAriaTreeId,
  isGridRowOfTable,
  getExposedCopy,
  isHiddenByAriaTree,
  readAriaTreeLayout,
  reconcileAriaCells,
  reconcileAriaTree,
} from 'walkontable/overlay/ariaCells';
import type { AriaCellsTable, AriaTreeLayout, CellBlock } from 'walkontable/overlay/ariaCells';
import { noteAttached } from 'walkontable/utils/attachedRows';

const GUID = 'ht_1';

/**
 * Builds a layout of a 6 by 5 grid with one row header column and the given frozen counts.
 *
 * @param {Partial<AriaTreeLayout>} overrides The values that differ.
 * @returns {AriaTreeLayout}
 */
function layout(overrides: Partial<AriaTreeLayout> = {}): AriaTreeLayout {
  return {
    totalRows: 6,
    totalColumns: 5,
    fixedRowsTop: 0,
    fixedRowsBottom: 0,
    fixedColumnsStart: 0,
    fixedColumnsEnd: 0,
    rowHeadersCount: 1,
    ...overrides,
  };
}

/**
 * Builds a table as an overlay draws it: a body of the given rows and columns, each row starting with
 * `rowHeaders` header cells, and an optional head row over the same columns.
 *
 * @param {string} name The table's name.
 * @param {object} shape The rows and columns the table draws.
 * @param {number[]} shape.rows The grid rows.
 * @param {number[]} shape.columns The grid columns.
 * @param {number} [shape.rowHeaders] The number of row header cells per row.
 * @param {boolean} [shape.head] Whether the table draws a head row.
 * @returns {AriaCellsTable}
 */
function table(
  name: string,
  { rows, columns, rowHeaders = 0, head = false }: {
    rows: number[], columns: number[], rowHeaders?: number, head?: boolean,
  },
): AriaCellsTable {
  const THEAD = document.createElement('thead');
  const TBODY = document.createElement('tbody');
  const buildRow = (label: string, cellTag: string) => {
    const tr = document.createElement('tr');

    for (let index = 0; index < rowHeaders; index++) {
      tr.appendChild(document.createElement('th')).textContent = `${label}:h${index}`;
    }
    columns.forEach((column) => {
      tr.appendChild(document.createElement(cellTag)).textContent = `${label}:${column}`;
    });

    return tr;
  };

  if (head) {
    THEAD.appendChild(buildRow('head', 'th'));
  }
  rows.forEach(row => TBODY.appendChild(buildRow(String(row), 'td')));

  return {
    name,
    THEAD,
    TBODY,
    rowFilter: { renderedToSource: (index: number) => rows[index] },
    columnFilter: { renderedToSource: (index: number) => columns[index] },
  };
}

/**
 * The texts of the cells of a section that carry no `aria-hidden`, row by row.
 *
 * @param {HTMLElement | null} section The section.
 * @returns {string[][]}
 */
function exposed(section: HTMLElement | null): string[][] {
  return Array.from(section?.children ?? [], row => Array.from(row.children)
    .filter(cell => cell.getAttribute('aria-hidden') !== 'true')
    .map(cell => cell.textContent ?? ''));
}

/**
 * The texts of the cells a row lists in `aria-owns`, in the listed order.
 *
 * @param {Element} row The row.
 * @param {AriaCellsTable[]} tables The tables the ids are looked up in.
 * @returns {string[]}
 */
function owned(row: Element, tables: AriaCellsTable[]): string[] {
  const ids = (row.getAttribute('aria-owns') ?? '').split(' ').filter(Boolean);
  const cells = tables.flatMap(item => [
    ...Array.from(item.THEAD?.querySelectorAll('th, td') ?? []),
    ...Array.from(item.TBODY?.querySelectorAll('th, td') ?? []),
  ]);

  return ids.map(id => cells.find(cell => cell.id === id)?.textContent ?? `missing ${id}`);
}

describe('the rules of the grid\'s single accessibility tree', () => {
  it('puts a row in the band of its frozen edge, and a column header in the top band', () => {
    const grid = layout({ fixedRowsTop: 2, fixedRowsBottom: 1 });

    expect([-1, 0, 1, 2, 4, 5].map(row => getRowBand(grid, row)))
      .toEqual(['top', 'top', 'top', 'middle', 'middle', 'bottom']);
    expect(getRowBand(layout(), 0)).toBe('middle');
    expect(getRowBand(layout(), -1)).toBe('top');
  });

  it.each([
    ['row headers', { rowHeadersCount: 1 }, 'main'],
    ['row headers and frozen start and end columns', { fixedColumnsStart: 2, fixedColumnsEnd: 1 }, 'main'],
    ['frozen start columns and no row headers', { rowHeadersCount: 0, fixedColumnsStart: 1 }, 'main'],
    ['neither', { rowHeadersCount: 0 }, 'main'],
    ['frozen end columns beside other columns', { rowHeadersCount: 0, fixedColumnsEnd: 2 }, 'main'],
    ['every column frozen at the start, with row headers', { fixedColumnsStart: 5 }, 'start'],
    [
      'every column frozen at the start or the end',
      { rowHeadersCount: 0, fixedColumnsStart: 3, fixedColumnsEnd: 2 },
      'start',
    ],
    ['no columns, with row headers', { totalColumns: 0 }, 'start'],
    ['every column frozen at the end', { rowHeadersCount: 0, fixedColumnsEnd: 5 }, 'end'],
    ['frozen counts larger than the grid', { fixedColumnsStart: 9, fixedColumnsEnd: 9 }, 'start'],
  ])('leads each row with the segment for %s', (_, overrides, segment) => {
    expect(getLeadingSegment(layout(overrides))).toBe(segment);
  });

  it('makes a grid row a row of one table only: the leading table of the row\'s band', () => {
    const grid = layout({ fixedRowsTop: 1, fixedRowsBottom: 1, fixedColumnsStart: 1, fixedColumnsEnd: 1 });
    const tables = [
      'master', 'top', 'bottom', 'inline_start', 'inline_end', 'top_inline_start_corner',
      'top_inline_end_corner', 'bottom_inline_start_corner', 'bottom_inline_end_corner',
    ];
    const rowTables = (row: number) => tables.filter(name => isGridRowOfTable(name, grid, row));

    // The tables of the columns between the frozen ones carry the rows: the main table and its top and bottom
    // clones. The corners and the side clones take part of each row through `aria-owns`.
    expect(rowTables(-1)).toEqual(['top']);
    expect(rowTables(0)).toEqual(['top']);
    expect(rowTables(3)).toEqual(['master']);
    expect(rowTables(5)).toEqual(['bottom']);
  });

  it('makes the start tables the tables of the rows when no column stands between the frozen ones', () => {
    const grid = layout({ fixedRowsTop: 1, fixedRowsBottom: 1, fixedColumnsStart: 3, fixedColumnsEnd: 2 });
    const tables = [
      'master', 'top', 'bottom', 'inline_start', 'inline_end', 'top_inline_start_corner',
      'top_inline_end_corner', 'bottom_inline_start_corner', 'bottom_inline_end_corner',
    ];
    const rowTables = (row: number) => tables.filter(name => isGridRowOfTable(name, grid, row));

    expect(rowTables(-1)).toEqual(['top_inline_start_corner']);
    expect(rowTables(0)).toEqual(['top_inline_start_corner']);
    expect(rowTables(3)).toEqual(['inline_start']);
    expect(rowTables(5)).toEqual(['bottom_inline_start_corner']);
  });

  it('makes the master the table of the body rows, with or without row headers', () => {
    const grid = layout({ fixedRowsTop: 1 });

    expect(isGridRowOfTable('master', layout({ rowHeadersCount: 0, fixedRowsTop: 1 }), 3)).toBe(true);
    expect(isGridRowOfTable('inline_start', grid, 3)).toBe(false);
    expect(isGridRowOfTable('master', grid, 3)).toBe(true);
    // The master draws a copy of the frozen top row under the top clone: that row is the top clone's.
    expect(isGridRowOfTable('master', grid, 0)).toBe(false);
    expect(isGridRowOfTable('top', grid, 0)).toBe(true);
    expect(isGridRowOfTable('top', grid, -1)).toBe(true);
  });

  it('reads no layout for a grid without accessibility attributes or without an instance id', () => {
    const settings = (values: Record<string, unknown>) => ({
      getSetting: (key: string) => ({
        ariaTags: true,
        guid: GUID,
        totalRows: 6,
        totalColumns: 5,
        fixedRowsTop: 1,
        fixedRowsBottom: 0,
        fixedColumnsStart: 2,
        fixedColumnsEnd: 0,
        rowHeaders: [() => {}],
        ...values,
      } as Record<string, unknown>)[key],
    });

    expect(readAriaTreeLayout(settings({ ariaTags: false }))).toBeNull();
    expect(readAriaTreeLayout(settings({ guid: undefined }))).toBeNull();
    expect(readAriaTreeLayout(settings({}))).toEqual(layout({ fixedRowsTop: 1, fixedColumnsStart: 2 }));
  });
});

describe('reconcileAriaCells', () => {
  it('joins the row headers and the cells of a grid with headers into one row each', () => {
    const grid = layout();
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1, 2], rowHeaders: 1, head: true }),
      table('top', { rows: [], columns: [0, 1, 2], rowHeaders: 1, head: true }),
      table('inline_start', { rows: [0, 1], columns: [], rowHeaders: 1, head: true }),
      table('top_inline_start_corner', { rows: [], columns: [], rowHeaders: 1, head: true }),
    ];
    const [master, top, start, corner] = tables;

    reconcileAriaCells(tables, grid, 1, GUID);

    // The corner cell is drawn by the top clone and by the corner: the corner exposes it, and the top
    // clone's head row, which stands for the header row, takes it first.
    expect(exposed(top.THEAD)).toEqual([['head:0', 'head:1', 'head:2']]);
    expect(exposed(corner.THEAD)).toEqual([['head:h0']]);
    expect(owned(top.THEAD!.children[0], tables)).toEqual(['head:h0', 'head:0', 'head:1', 'head:2']);
    // The master's rows lead and take the row headers from the start clone, in column order.
    expect(exposed(start.TBODY)).toEqual([['0:h0'], ['1:h0']]);
    expect(owned(master.TBODY!.children[0], tables)).toEqual(['0:h0', '0:0', '0:1', '0:2']);
    expect(owned(master.TBODY!.children[1], tables)).toEqual(['1:h0', '1:0', '1:1', '1:2']);
    // The rows that do not stand for a grid row take nothing.
    expect(start.TBODY!.children[0].hasAttribute('aria-owns')).toBe(false);
    expect(corner.THEAD!.children[0].hasAttribute('aria-owns')).toBe(false);
  });

  it('lists the leading row\'s own cells before the cells it takes, and gives no list to a row that takes none', () => {
    // The master's row leads: the start clone draws the header and the frozen column, the master the rest.
    const tables = [
      table('master', { rows: [0], columns: [0, 1, 2], rowHeaders: 1 }),
      table('inline_start', { rows: [0], columns: [0], rowHeaders: 1 }),
    ];
    const [master, start] = tables;
    const container = document.body.appendChild(document.createElement('div'));

    tables.forEach((item) => {
      container.appendChild(document.createElement('table')).appendChild(item.TBODY!);
    });
    reconcileAriaCells(tables, layout({ fixedColumnsStart: 1 }), 0, GUID);

    const ids = master.TBODY!.children[0].getAttribute('aria-owns')!.split(' ');
    const masterCells = master.TBODY!.querySelectorAll('td');

    expect(start.TBODY!.children[0].hasAttribute('aria-owns')).toBe(false);

    // WebKit drops the natural children of a row that owns others, so the list is the whole row.
    expect(ids.map(id => document.getElementById(id))).toEqual([
      start.TBODY!.querySelector('th'), start.TBODY!.querySelector('td'), masterCells[1], masterCells[2],
    ]);
    expect(new Set(ids).size).toBe(4);
    expect(start.TBODY!.children[0].hasAttribute('aria-owns')).toBe(false);
    // The master's hidden row header and its covered copy of the frozen column are in no list.
    expect(master.TBODY!.querySelector('th')!.id).toBe('');
    expect(masterCells[0].id).toBe('');
    container.remove();

    // Every column is frozen at the start: the start clone leads, and the master's cells are covered copies,
    // so the row takes none.
    const frozen = [
      table('master', { rows: [0], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0], columns: [0, 1], rowHeaders: 1 }),
    ];
    const row = frozen[1].TBODY!.children[0];

    reconcileAriaCells(frozen, layout({ totalColumns: 2, fixedColumnsStart: 2 }), 0, GUID);

    expect(exposed(frozen[1].TBODY)).toEqual([['0:h0', '0:0', '0:1']]);
    expect(row.hasAttribute('aria-owns')).toBe(false);
    expect(Array.from(row.children, cell => cell.id)).toEqual(['', '', '']);
  });

  it('leaves the sections the stylesheet hides alone: the master\'s head and its row headers', () => {
    const tables = [
      table('master', { rows: [0], columns: [0, 1], rowHeaders: 1, head: true }),
      table('inline_start', { rows: [0], columns: [], rowHeaders: 1, head: true }),
    ];

    reconcileAriaCells(tables, layout(), 1, GUID);

    expect(tables[0].THEAD!.querySelectorAll('[aria-hidden]').length).toBe(0);
    expect(tables[0].TBODY!.querySelector('th')!.hasAttribute('aria-hidden')).toBe(false);
    expect(tables[1].THEAD!.querySelectorAll('[aria-hidden]').length).toBe(0);
  });

  it('exposes each cell once and joins a row over three tables, with every edge frozen', () => {
    const grid = layout({ fixedRowsTop: 1, fixedRowsBottom: 1, fixedColumnsStart: 1, fixedColumnsEnd: 1 });
    const all = [0, 1, 2, 3, 4];
    const tables = [
      table('master', { rows: [0, 1, 2, 3, 4, 5], columns: all, rowHeaders: 1, head: true }),
      table('top', { rows: [0], columns: all, rowHeaders: 1, head: true }),
      table('bottom', { rows: [5], columns: all, rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1, 2, 3, 4, 5], columns: [0], rowHeaders: 1, head: true }),
      table('inline_end', { rows: [0, 1, 2, 3, 4, 5], columns: [4], head: true }),
      table('top_inline_start_corner', { rows: [0], columns: [0], rowHeaders: 1, head: true }),
      table('top_inline_end_corner', { rows: [0], columns: [4], head: true }),
      table('bottom_inline_start_corner', { rows: [5], columns: [0], rowHeaders: 1 }),
      table('bottom_inline_end_corner', { rows: [5], columns: [4] }),
    ];
    const byName = new Map(tables.map(item => [item.name, item]));
    // A row that takes cells from other tables lists all of its cells, its own included.
    const fullRow = (tableName: string, section: 'THEAD' | 'TBODY', index: number) => (
      owned(byName.get(tableName)![section]!.children[index], tables)
    );

    reconcileAriaCells(tables, grid, 1, GUID);

    const cells = (row: string) => [`${row}:h0`, `${row}:0`, `${row}:1`, `${row}:2`, `${row}:3`, `${row}:4`];

    // The tables of the columns between the frozen ones lead: the top clone for the head row and the
    // frozen top row, the master for the body, and the bottom clone for the frozen bottom row.
    expect(fullRow('top', 'THEAD', 0)).toEqual(cells('head'));
    expect(fullRow('top', 'TBODY', 0)).toEqual(cells('0'));
    expect(fullRow('master', 'TBODY', 2)).toEqual(cells('2'));
    expect(fullRow('bottom', 'TBODY', 0)).toEqual(cells('5'));
    // The start and end tables' rows are presentation rows and take nothing.
    [
      ['top_inline_start_corner', 'THEAD', 0], ['top_inline_start_corner', 'TBODY', 0],
      ['inline_start', 'TBODY', 2], ['inline_end', 'TBODY', 2], ['bottom_inline_start_corner', 'TBODY', 0],
    ].forEach(([tableName, section, index]) => {
      expect(byName.get(tableName as string)![section as 'THEAD' | 'TBODY']!.children[index as number]
        .hasAttribute('aria-owns')).toBe(false);
    });
    // No other table's row lists a cell: each grid row is one row.
    expect(tables.flatMap(item => [
      ...Array.from(item.THEAD!.querySelectorAll('[aria-owns]')),
      ...Array.from(item.TBODY!.querySelectorAll('[aria-owns]')),
    ]).length).toBe(1 + 1 + 4 + 1);

    // Every data cell of the grid is exposed by exactly one table: 6 rows of 5 cells, none twice.
    const dataCells = tables.flatMap(item => exposed(item.TBODY).flat()).filter(text => !text.endsWith(':h0'));

    expect(dataCells.length).toBe(30);
    expect(new Set(dataCells).size).toBe(30);
  });

  it('leads the rows with the master in a grid with no row header and no frozen start column too', () => {
    const grid = layout({ rowHeadersCount: 0, fixedColumnsEnd: 1 });
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1, 2, 3, 4] }),
      table('inline_end', { rows: [0, 1], columns: [4] }),
    ];

    reconcileAriaCells(tables, grid, 0, GUID);

    expect(exposed(tables[0].TBODY)).toEqual([['0:0', '0:1', '0:2', '0:3'], ['1:0', '1:1', '1:2', '1:3']]);
    expect(owned(tables[0].TBODY!.children[0], tables)).toEqual(['0:0', '0:1', '0:2', '0:3', '0:4']);
    expect(tables[1].TBODY!.children[0].hasAttribute('aria-owns')).toBe(false);
  });

  it('follows a changed layout: a hidden copy is exposed again and the lists are rebuilt', () => {
    const tables = [
      table('master', { rows: [0], columns: [0, 1, 2], rowHeaders: 1 }),
      table('inline_start', { rows: [0], columns: [0], rowHeaders: 1 }),
    ];
    const [master, start] = tables;

    reconcileAriaCells(tables, layout({ fixedColumnsStart: 1 }), 0, GUID);

    expect(exposed(master.TBODY)).toEqual([['0:h0', '0:1', '0:2']]);
    expect(isHiddenByAriaTree(master.TBODY!.querySelector('td')!)).toBe(true);
    expect(owned(master.TBODY!.children[0], tables)).toEqual(['0:h0', '0:0', '0:1', '0:2']);

    // The column is no longer frozen: the start clone draws the row header only.
    start.TBODY!.querySelector('td')!.remove();
    start.columnFilter = { renderedToSource: () => 0 };
    reconcileAriaCells(tables, layout(), 0, GUID);

    expect(isHiddenByAriaTree(master.TBODY!.querySelector('td')!)).toBe(false);
    expect(master.TBODY!.querySelector('td')!.hasAttribute('aria-hidden')).toBe(false);
    expect(exposed(start.TBODY)).toEqual([['0:h0']]);
    expect(owned(master.TBODY!.children[0], tables)).toEqual(['0:h0', '0:0', '0:1', '0:2']);
  });

  it('writes nothing on a second run over an unchanged grid', () => {
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1, 2], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1], columns: [0], rowHeaders: 1 }),
    ];
    const grid = layout({ fixedColumnsStart: 1 });

    reconcileAriaCells(tables, grid, 0, GUID);

    const setAttribute = jest.spyOn(Element.prototype, 'setAttribute');
    const removeAttribute = jest.spyOn(Element.prototype, 'removeAttribute');

    reconcileAriaCells(tables, grid, 0, GUID);

    expect(setAttribute).not.toHaveBeenCalled();
    expect(removeAttribute).not.toHaveBeenCalled();
    setAttribute.mockRestore();
    removeAttribute.mockRestore();
  });

  it('keeps an id a renderer gave a cell, and an aria-hidden it wrote itself', () => {
    const tables = [
      table('master', { rows: [0], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0], columns: [], rowHeaders: 1 }),
    ];
    const [first, second] = Array.from(tables[0].TBODY!.querySelectorAll('td'));
    const header = tables[1].TBODY!.querySelector('th')!;

    first.id = 'my-cell';
    second.setAttribute('aria-hidden', 'true');
    reconcileAriaCells(tables, layout(), 0, GUID);

    expect(first.id).toBe('my-cell');
    expect(hasAriaTreeId(first)).toBe(false);
    expect(hasAriaTreeId(second)).toBe(true);
    expect(hasAriaTreeId(header)).toBe(true);
    expect(tables[0].TBODY!.children[0].getAttribute('aria-owns')).toBe(`${header.id} my-cell ${second.id}`);
    // Not the pass's own: it neither claims the attribute nor removes it.
    expect(isHiddenByAriaTree(second)).toBe(false);
    expect(second.getAttribute('aria-hidden')).toBe('true');
  });

  it('judges a cell of a merged block by the block\'s first cell, and lists no cell the block covers', () => {
    // Columns 1 and 2 of row 0 are one block; column 0 is frozen. A second block starts in the frozen column.
    const grid = layout({ fixedColumnsStart: 1 });
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1, 2, 3], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1], columns: [0], rowHeaders: 1 }),
    ];
    const [master, start] = tables;
    const masterCells = (row: number) => Array.from(master.TBODY!.children[row].querySelectorAll('td'));

    masterCells(0)[1].colSpan = 2;
    masterCells(0)[2].style.display = 'none';
    // Row 1: the block starts at the frozen column 0 and reaches column 1, which the master draws as a slice.
    masterCells(1)[1].style.display = '';

    const blocks = new Map<string, CellBlock>([
      ['0:1', [0, 1, 0, 2]], ['0:2', [0, 1, 0, 2]], ['1:0', [1, 0, 1, 1]], ['1:1', [1, 0, 1, 1]],
    ]);

    reconcileAriaCells(tables, grid, 0, GUID, (row, column) => blocks.get(`${row}:${column}`) ?? null);

    expect(owned(master.TBODY!.children[0], tables)).toEqual(['0:h0', '0:0', '0:1', '0:3']);
    // The master's slice of the block that starts in the frozen column is a copy of the start clone's cell.
    expect(isHiddenByAriaTree(masterCells(1)[1])).toBe(true);
    expect(owned(master.TBODY!.children[1], tables)).toEqual(['1:h0', '1:0', '1:2', '1:3']);
    expect(start.TBODY!.querySelectorAll('[aria-owns]').length).toBe(0);
  });

  it('skips a table that was never drawn', () => {
    const drawn = table('master', { rows: [0], columns: [0], rowHeaders: 0 });
    const never: AriaCellsTable = { name: 'top', THEAD: null, TBODY: null, rowFilter: null, columnFilter: null };

    expect(() => reconcileAriaCells([drawn, never], layout({ rowHeadersCount: 0 }), 0, GUID)).not.toThrow();
    expect(exposed(drawn.TBODY)).toEqual([['0:0']]);
  });

  it('exposes the only slice on screen of a block whose first cell\'s table draws none of it', () => {
    // A block over rows 95-99 reaches into the three frozen bottom rows. Scrolled to the top, the master draws
    // rows 0-2, so the bottom clone's slice (rows 97-99, one spanning cell) is the only copy of the block.
    const grid = layout({ totalRows: 100, fixedRowsBottom: 3, rowHeadersCount: 0 });
    const build = (masterRows: number[]) => {
      const tables = [
        table('master', { rows: masterRows, columns: [0, 1] }),
        table('bottom', { rows: [97, 98, 99], columns: [0, 1] }),
      ];
      const slices = Array.from(tables[1].TBODY!.children, row => row.children[1] as HTMLTableCellElement);

      slices[0].rowSpan = 3;
      slices[1].style.display = 'none';
      slices[2].style.display = 'none';

      return { tables, slice: slices[0] };
    };
    const getBlock = (row: number, column: number): CellBlock | null => (
      column === 1 && row >= 95 ? [95, 1, 99, 1] : null
    );
    const atTop = build([0, 1, 2]);

    reconcileAriaCells(atTop.tables, grid, 0, GUID, getBlock);

    expect(isHiddenByAriaTree(atTop.slice)).toBe(false);
    expect(exposed(atTop.tables[1].TBODY)[0]).toEqual(['97:0', '97:1']);

    // Scrolled so the master draws the block's first rows, the master's copy owns the block again.
    const scrolled = build([94, 95, 96]);

    reconcileAriaCells(scrolled.tables, grid, 0, GUID, getBlock);

    expect(isHiddenByAriaTree(scrolled.slice)).toBe(true);
  });

  it('gives its own id to a copy that shares a renderer\'s id with a copy earlier in the document', () => {
    // A renderer paints every copy of a cell, so the master's (hidden) copy and the top clone's share the id.
    const grid = layout({ fixedRowsTop: 1 });
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1], rowHeaders: 1 }),
      table('top', { rows: [0], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1], columns: [], rowHeaders: 1 }),
      table('top_inline_start_corner', { rows: [0], columns: [], rowHeaders: 1 }),
    ];
    const container = document.body.appendChild(document.createElement('div'));

    tables.forEach((item) => {
      container.appendChild(document.createElement('table')).appendChild(item.TBODY!);
    });

    const [masterCopy, topCopy] = [tables[0], tables[1]].map(item => item.TBODY!.querySelectorAll('td')[1]);

    masterCopy.id = 'cell-0-1';
    topCopy.id = 'cell-0-1';
    reconcileAriaCells(tables, grid, 0, GUID);

    const listed = tables[1].TBODY!.children[0].getAttribute('aria-owns')!.split(' ')
      .map(id => document.getElementById(id));

    expect(listed).toEqual([
      tables[3].TBODY!.querySelector('th'), tables[1].TBODY!.querySelectorAll('td')[0], topCopy,
    ]);
    expect(topCopy.id).not.toBe('cell-0-1');
    expect(masterCopy.id).toBe('cell-0-1');
    container.remove();
  });

  it('notices a copy that takes a renderer\'s id earlier in the document after the list was written', () => {
    const grid = layout({ fixedRowsTop: 1 });
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1], rowHeaders: 1 }),
      table('top', { rows: [0], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1], columns: [], rowHeaders: 1 }),
      table('top_inline_start_corner', { rows: [0], columns: [], rowHeaders: 1 }),
    ];
    const container = document.body.appendChild(document.createElement('div'));

    tables.forEach((item) => {
      container.appendChild(document.createElement('table')).appendChild(item.TBODY!);
    });

    const [masterCopy, topCopy] = [tables[0], tables[1]].map(item => item.TBODY!.querySelectorAll('td')[1]);

    // Scrolled away, the master's copy does not carry the id yet: the top clone's copy is listed under it.
    topCopy.id = 'cell-0-1';
    reconcileAriaCells(tables, grid, 0, GUID);
    expect(tables[1].TBODY!.children[0].getAttribute('aria-owns')).toContain('cell-0-1');

    // Scrolled back, the renderer paints the master's copy with the same id, earlier in the document, and
    // paints the top clone's copy again after it (jsdom resolves an id to the element that took it first).
    masterCopy.id = 'cell-0-1';
    topCopy.removeAttribute('id');
    topCopy.id = 'cell-0-1';
    expect(document.getElementById('cell-0-1')).toBe(masterCopy);
    reconcileAriaCells(tables, grid, 0, GUID);

    const listed = tables[1].TBODY!.children[0].getAttribute('aria-owns')!.split(' ')
      .map(id => document.getElementById(id));

    expect(listed).toEqual([
      tables[3].TBODY!.querySelector('th'), tables[1].TBODY!.querySelectorAll('td')[0], topCopy,
    ]);
    container.remove();
  });

  it('keeps the pairing of rows that move together and writes nothing while no renderer reported an attached row', () => {
    const tables = [
      table('master', { rows: [0, 1, 2], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1, 2], columns: [], rowHeaders: 1 }),
    ];
    const grid = layout();

    reconcileAriaCells(tables, grid, 0, GUID);

    // The first row element of every table is reused for the next row below the band.
    tables.forEach((item) => {
      item.TBODY!.appendChild(item.TBODY!.children[0]);
      item.rowFilter = { renderedToSource: (index: number) => index + 1 };
    });

    const setAttribute = jest.spyOn(Element.prototype, 'setAttribute');
    const removeAttribute = jest.spyOn(Element.prototype, 'removeAttribute');

    reconcileAriaCells(tables, grid, 0, GUID);

    expect(setAttribute).not.toHaveBeenCalled();
    expect(removeAttribute).not.toHaveBeenCalled();
    setAttribute.mockRestore();
    removeAttribute.mockRestore();
    expect(owned(tables[0].TBODY!.children[2], tables)).toEqual(['0:h0', '0:0', '0:1']);
  });

  describe('a row or a cell that a renderer attached again', () => {
    /**
     * Runs the pass and returns the rows whose `aria-owns` it removed and the rows it set, in call order.
     *
     * @param {AriaCellsTable[]} tables The tables.
     * @returns {{ removed: Element[], set: Element[], order: string[] }}
     */
    function ownsWrites(tables: AriaCellsTable[]): { removed: Element[], set: Element[], order: string[] } {
      const writes = { removed: [] as Element[], set: [] as Element[], order: [] as string[] };
      const setAttribute = jest.spyOn(Element.prototype, 'setAttribute').mockImplementation(function(
        this: Element, name: string,
      ) {
        if (name === 'aria-owns') {
          writes.set.push(this);
          writes.order.push('set');
        }
      });
      const removeAttribute = jest.spyOn(Element.prototype, 'removeAttribute').mockImplementation(function(
        this: Element, name: string,
      ) {
        if (name === 'aria-owns') {
          writes.removed.push(this);
          writes.order.push('remove');
        }
      });

      try {
        reconcileAriaCells(tables, layout(), 0, GUID);
      } finally {
        setAttribute.mockRestore();
        removeAttribute.mockRestore();
      }

      return writes;
    }

    /**
     * Builds a master table and the inline-start clone that draws its row headers, joined once.
     *
     * @returns {AriaCellsTable[]}
     */
    function joinedTables(): AriaCellsTable[] {
      const tables = [
        table('master', { rows: [0, 1, 2], columns: [0, 1], rowHeaders: 1 }),
        table('inline_start', { rows: [0, 1, 2], columns: [], rowHeaders: 1 }),
      ];

      reconcileAriaCells(tables, layout(), 0, GUID);

      return tables;
    }

    it('writes the unchanged list of an owner row again, removed and then set, when the row was attached', () => {
      const tables = joinedTables();
      const row = tables[0].TBODY!.children[1];
      const list = row.getAttribute('aria-owns');

      noteAttached(tables[0].TBODY!.insertBefore(row, row.nextSibling));

      const writes = ownsWrites(tables);

      expect(writes.removed).toEqual([row]);
      expect(writes.set).toEqual([row]);
      expect(writes.order).toEqual(['remove', 'set']);
      expect(row.getAttribute('aria-owns')).toBe(list);
    });

    it('writes the list of the owner row again when the row of a cell it lists was attached', () => {
      const tables = joinedTables();
      const owner = tables[0].TBODY!.children[2];
      const headerRow = tables[1].TBODY!.children[2];

      noteAttached(tables[1].TBODY!.appendChild(headerRow));

      const writes = ownsWrites(tables);

      expect(writes.removed).toEqual([owner]);
      expect(writes.set).toEqual([owner]);
    });

    it('writes the list of the owner row again when a listed cell was put into its row', () => {
      const tables = joinedTables();
      const owner = tables[0].TBODY!.children[0];
      const header = tables[1].TBODY!.children[0].children[0];

      noteAttached(header.parentNode!.appendChild(header));

      expect(ownsWrites(tables).set).toEqual([owner]);
    });

    it('writes the list once: the pass after it writes nothing', () => {
      const tables = joinedTables();

      noteAttached(tables[0].TBODY!.appendChild(tables[0].TBODY!.children[0]));
      tables.forEach((item) => {
        item.rowFilter = { renderedToSource: (index: number) => [1, 2, 0][index] };
      });
      tables[1].TBODY!.appendChild(tables[1].TBODY!.children[0]);
      ownsWrites(tables);

      expect(ownsWrites(tables)).toEqual({ removed: [], set: [], order: [] });
    });

    it('writes nothing when no row and no cell was attached', () => {
      expect(ownsWrites(joinedTables())).toEqual({ removed: [], set: [], order: [] });
    });

    it('drops the record of a row that stands for no grid row, so a later pass does not write for it', () => {
      const tables = [
        table('master', { rows: [0, 1], columns: [0, 1], rowHeaders: 1 }),
        table('inline_start', { rows: [0, 1, 2], columns: [], rowHeaders: 1 }),
      ];

      reconcileAriaCells(tables, layout(), 0, GUID);
      noteAttached(tables[1].TBODY!.appendChild(tables[1].TBODY!.children[2]));
      ownsWrites(tables);

      const row = tables[0].TBODY!.appendChild(tables[0].TBODY!.children[0].cloneNode(true)) as Element;

      row.removeAttribute('aria-owns');
      Array.from(row.children).forEach(cell => cell.removeAttribute('id'));
      tables[0].rowFilter = { renderedToSource: (index: number) => index };

      const writes = ownsWrites(tables);

      expect(writes.removed).toEqual([]);
      expect(writes.set).toEqual([row]);
    });
  });

  it('gives a recycled cell whose renderer cleared its id the same id back', () => {
    const tables = [
      table('master', { rows: [0], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0], columns: [], rowHeaders: 1 }),
    ];
    const cell = tables[0].TBODY!.querySelector('td')!;

    reconcileAriaCells(tables, layout(), 0, GUID);

    const id = cell.id;

    cell.removeAttribute('id');
    reconcileAriaCells(tables, layout(), 0, GUID);

    expect(cell.id).toBe(id);
    expect(tables[0].TBODY!.children[0].getAttribute('aria-owns')).toContain(id);
  });

  it('tells the pass\'s id of a header from an id a renderer wrote over it', () => {
    const tables = [
      table('top', { rows: [], columns: [0, 1], rowHeaders: 1, head: true }),
      table('top_inline_start_corner', { rows: [], columns: [], rowHeaders: 1, head: true }),
    ];
    const header = tables[0].THEAD!.querySelectorAll('th')[1];

    reconcileAriaCells(tables, layout(), 1, GUID);
    expect(hasAriaTreeId(header)).toBe(true);

    header.id = 'my-header';
    expect(hasAriaTreeId(header)).toBe(false);
    reconcileAriaCells(tables, layout(), 1, GUID);
    expect(header.id).toBe('my-header');

    header.removeAttribute('id');
    reconcileAriaCells(tables, layout(), 1, GUID);
    expect(hasAriaTreeId(header)).toBe(true);
  });

  it('asks the host about blocks only when a body draws a spanning cell', () => {
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1], columns: [], rowHeaders: 1 }),
    ];
    const getBlock = jest.fn(() => null);

    reconcileAriaCells(tables, layout(), 0, GUID, getBlock);
    expect(getBlock).not.toHaveBeenCalled();

    tables[0].TBODY!.querySelector('td')!.colSpan = 2;
    reconcileAriaCells(tables, layout(), 0, GUID, getBlock);
    expect(getBlock).toHaveBeenCalled();
  });

  it('does not ask the host about blocks for a spanning cell of a table inside a cell', () => {
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1], columns: [], rowHeaders: 1 }),
    ];
    const getBlock = jest.fn(() => null);
    const nested = document.createElement('table');

    // A nested grid with merged cells, or a table an `html` renderer drew.
    nested.innerHTML = '<tbody><tr><td rowspan="2" colspan="2">nested</td></tr><tr></tr></tbody>';
    tables[0].TBODY!.querySelector('td')!.appendChild(nested);

    reconcileAriaCells(tables, layout(), 0, GUID, getBlock);
    expect(getBlock).not.toHaveBeenCalled();
  });

  it('finds a spanning cell through the rows that hold cells, without a query on a body that holds husks', () => {
    const master = table('master', { rows: [0, 1], columns: [0, 1], rowHeaders: 1 });
    const body = master.TBODY!;
    const band = Array.from(body.children) as HTMLElement[];
    const run = document.createElement('tr');

    run.innerHTML = `<td><div><div><table><tbody>${'<tr></tr>'.repeat(30)}</tbody></table></div></div></td>`;
    body.insertBefore(run, body.firstChild);

    const held = { ...master, getTreeRows: () => band.map((row, index) => ({ row, gridRow: index })) };
    const bodySpy = jest.spyOn(body, 'querySelector');

    expect(drawsSpanningCell(held)).toBe(false);
    band[1].querySelector('td')!.rowSpan = 2;
    expect(drawsSpanningCell(held)).toBe(true);
    expect(bodySpy).not.toHaveBeenCalled();

    expect(drawsSpanningCell({ ...master, getTreeRows: () => null })).toBe(true);
    expect(bodySpy).toHaveBeenCalledTimes(1);
  });

  it('does not count a spanning cell of a table inside a cell of a row that holds cells', () => {
    const master = table('master', { rows: [0, 1], columns: [0, 1], rowHeaders: 1 });
    const band = Array.from(master.TBODY!.children) as HTMLElement[];
    const nested = document.createElement('table');

    nested.innerHTML = '<tbody><tr><td rowspan="2" colspan="2">nested</td></tr><tr></tr></tbody>';
    band[0].querySelector('td')!.appendChild(nested);

    expect(drawsSpanningCell({ ...master, getTreeRows: () => band.map((row, index) => ({ row, gridRow: index })) }))
      .toBe(false);
  });

  it('asks the host about a cell once in a pass, however many tables draw it', () => {
    const grid = layout({ fixedRowsTop: 1, fixedColumnsStart: 1 });
    // The frozen cell (0, 0) is drawn four times: by the master, both side clones, and the corner.
    const tables = [
      table('master', { rows: [0, 1], columns: [0, 1, 2], rowHeaders: 1 }),
      table('top', { rows: [0], columns: [0, 1, 2], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 1], columns: [0], rowHeaders: 1 }),
      table('top_inline_start_corner', { rows: [0], columns: [0], rowHeaders: 1 }),
    ];
    const getBlock = jest.fn((): CellBlock | null => null);

    tables[0].TBODY!.querySelector('td')!.colSpan = 2;
    reconcileAriaCells(tables, grid, 0, GUID, getBlock);

    const asked = getBlock.mock.calls.map(([row, column]) => `${row},${column}`);

    expect(asked.filter(cell => cell === '0,0').length).toBe(1);
    expect(asked.length).toBe(new Set(asked).size);
    expect([...asked].sort()).toEqual(['0,0', '0,1', '0,2', '1,0', '1,1', '1,2']);

    // The answers are kept for one pass only: the next draw asks again.
    reconcileAriaCells(tables, grid, 0, GUID, getBlock);
    expect(getBlock).toHaveBeenCalledTimes(12);
  });

  describe('a header that spans columns across a freeze line (nested headers)', () => {
    const headCells = (item: AriaCellsTable) => Array.from(item.THEAD!.children[0].children) as HTMLTableCellElement[];
    const hidden = (item: AriaCellsTable) => headCells(item).map(cell => cell.getAttribute('aria-hidden'));
    // The host's answer for a grid whose headers span the given column ranges: the first column of the range
    // a column is in, and the column itself outside every range.
    const headerStarts = (...spans: Array<[number, number]>) => (headerLevel: number, column: number) => (
      spans.find(([first, last]) => column >= first && column <= last)?.[0] ?? column
    );
    // Draws a header part the way NestedHeaders does: the first cell carries the colspan of the columns the
    // table draws, and the cells it spans stay in the row.
    const drawPart = (item: AriaCellsTable, cellIndex: number, span: number) => {
      headCells(item)[cellIndex].colSpan = span;
    };

    it('exposes the header once, in the table that draws it widest', () => {
      // Columns 3 and 4 are frozen at the end. The header over columns 2 to 4 starts in the top table,
      // and the end corner draws its last two columns as a header of its own.
      const grid = layout({ fixedColumnsEnd: 2 });
      const top = table('top', { rows: [], columns: [0, 1, 2, 3, 4], rowHeaders: 1, head: true });
      const startCorner = table('top_inline_start_corner', { rows: [], columns: [], rowHeaders: 1, head: true });
      const endCorner = table('top_inline_end_corner', { rows: [], columns: [3, 4], head: true });

      drawPart(top, 3, 3);
      drawPart(endCorner, 0, 2);
      reconcileAriaCells([top, startCorner, endCorner], grid, 1, GUID, null, headerStarts([2, 4]));

      // The top table: its row header copy and the columns its part spans are covered, the part is not.
      expect(hidden(top)).toEqual(['true', null, null, null, 'true', 'true']);
      expect(hidden(endCorner)).toEqual(['true', 'true']);
      expect(getExposedCopy(headCells(endCorner)[0])).toBe(headCells(top)[3]);

      const cells = [top, startCorner, endCorner].flatMap(headCells);
      const owned = (top.THEAD!.children[0].getAttribute('aria-owns') ?? '').split(' ')
        .map(id => cells.find(cell => cell.id === id)?.textContent);

      // The top table's head row leads and takes the row header corner from the start corner.
      expect(owned).toEqual(['head:h0', 'head:0', 'head:1', 'head:2']);
      expect(startCorner.THEAD!.children[0].hasAttribute('aria-owns')).toBe(false);
    });

    it('exposes a header the start corner clamps through the top table\'s full part', () => {
      // Columns 0 and 1 are frozen at the start, 3 and 4 at the end, and one header spans all five columns.
      // The start corner draws it over its two columns, the top table over all five.
      const grid = layout({ fixedColumnsStart: 2, fixedColumnsEnd: 2 });
      const top = table('top', { rows: [], columns: [0, 1, 2, 3, 4], rowHeaders: 1, head: true });
      const startCorner = table('top_inline_start_corner', { rows: [], columns: [0, 1], rowHeaders: 1, head: true });
      const endCorner = table('top_inline_end_corner', { rows: [], columns: [3, 4], head: true });

      drawPart(startCorner, 1, 2);
      drawPart(top, 1, 5);
      drawPart(endCorner, 0, 2);
      reconcileAriaCells([top, startCorner, endCorner], grid, 1, GUID, null, headerStarts([0, 4]));

      expect(hidden(startCorner)).toEqual([null, 'true', 'true']);
      expect(hidden(top)).toEqual(['true', null, 'true', 'true', 'true', 'true']);
      expect(hidden(endCorner)).toEqual(['true', 'true']);
      // The focus that lands on the corner's part moves to the part the tree exposes.
      expect(getExposedCopy(headCells(startCorner)[1])).toBe(headCells(top)[1]);
    });

    it('tells a part that is one column wide from a header of its own', () => {
      // The header spans columns 1 to 3: the start corner draws one column of it, the end corner one column,
      // and the top table all three. Columns 0 and 4 have headers of their own.
      const grid = layout({ fixedColumnsStart: 2, fixedColumnsEnd: 1 });
      const top = table('top', { rows: [], columns: [0, 1, 2, 3, 4], rowHeaders: 1, head: true });
      const startCorner = table('top_inline_start_corner', { rows: [], columns: [0, 1], rowHeaders: 1, head: true });
      const endCorner = table('top_inline_end_corner', { rows: [], columns: [3, 4], head: true });

      drawPart(top, 2, 3);
      reconcileAriaCells([top, startCorner, endCorner], grid, 1, GUID, null, headerStarts([1, 3]));

      expect(hidden(startCorner)).toEqual([null, null, 'true']);
      expect(hidden(top)).toEqual(['true', 'true', null, 'true', 'true', 'true']);
      expect(hidden(endCorner)).toEqual(['true', null]);
    });

    it('prefers the part whose table owns its first column when the parts are as wide', () => {
      // Scrolled to the end: the top table and the end corner both draw the last two columns of the header.
      const grid = layout({ fixedColumnsEnd: 2 });
      const top = table('top', { rows: [], columns: [3, 4], rowHeaders: 1, head: true });
      const startCorner = table('top_inline_start_corner', { rows: [], columns: [], rowHeaders: 1, head: true });
      const endCorner = table('top_inline_end_corner', { rows: [], columns: [3, 4], head: true });

      drawPart(top, 1, 2);
      drawPart(endCorner, 0, 2);
      reconcileAriaCells([top, startCorner, endCorner], grid, 1, GUID, null, headerStarts([2, 4]));

      expect(hidden(endCorner)).toEqual([null, 'true']);
      expect(hidden(top)).toEqual(['true', 'true', 'true']);
    });

    it('leaves a header that spans columns of one table alone', () => {
      const grid = layout({ fixedColumnsEnd: 2 });
      const top = table('top', { rows: [], columns: [0, 1, 2, 3, 4], rowHeaders: 1, head: true });
      const endCorner = table('top_inline_end_corner', { rows: [], columns: [3, 4], head: true });

      drawPart(top, 2, 2);
      reconcileAriaCells([top, endCorner], grid, 1, GUID, null, headerStarts([1, 2]));

      // The cell the header spans (column 2) is a column of it; the cells beside it are headers of their own.
      expect(hidden(top).slice(1, 4)).toEqual([null, null, 'true']);
      expect(hidden(endCorner)).toEqual([null, null]);
      expect(getExposedCopy(headCells(top)[2])).toBe(headCells(top)[2]);
    });

    it('asks the host once per header cell, and judges headers by ownership alone without a host answer', () => {
      const grid = layout({ fixedColumnsEnd: 2 });
      const build = () => [
        table('top', { rows: [], columns: [0, 1, 2, 3, 4], rowHeaders: 1, head: true }),
        table('top_inline_end_corner', { rows: [], columns: [3, 4], head: true }),
      ];
      const getHeaderStart = jest.fn(headerStarts([2, 4]));

      reconcileAriaCells(build(), grid, 1, GUID, null, getHeaderStart);

      // Five columns on one header level, asked once each, though two tables draw columns 3 and 4.
      expect(getHeaderStart.mock.calls.map(([level, column]) => `${level}:${column}`).sort())
        .toEqual(['0:0', '0:1', '0:2', '0:3', '0:4']);

      const [top, endCorner] = build();

      reconcileAriaCells([top, endCorner], grid, 1, GUID);

      expect(hidden(top)).toEqual(['true', null, null, null, 'true', 'true']);
      expect(hidden(endCorner)).toEqual([null, null]);
    });
  });

  it('leads the rows with the end tables when every column is frozen at the end', () => {
    const grid = layout({ rowHeadersCount: 0, fixedColumnsEnd: 5 });
    const all = [0, 1, 2, 3, 4];
    const tables = [
      table('master', { rows: [0, 1], columns: all }),
      table('inline_end', { rows: [0, 1], columns: all }),
    ];

    reconcileAriaCells(tables, grid, 0, GUID);

    expect(exposed(tables[0].TBODY)).toEqual([[], []]);
    expect(exposed(tables[1].TBODY)[0]).toEqual(['0:0', '0:1', '0:2', '0:3', '0:4']);
    expect(tables[1].TBODY!.children[0].hasAttribute('aria-owns')).toBe(false);
    expect(tables[0].TBODY!.children[0].hasAttribute('aria-owns')).toBe(false);
  });
});

describe('reconcileAriaCells over a body that holds more than the rendered band', () => {
  /**
   * Makes a table list its body rows as a rows renderer does while the body holds husks or a row kept for
   * the focus. The row filter keeps mapping a band index, as it does in the grid.
   *
   * @param {AriaCellsTable} item The table.
   * @param {Array<[number, number]>} treeRows The listed rows: the index of the row among the body's
   *   children, and its grid row.
   * @param {number} bandStart The grid row of the first row of the band.
   * @param {Array<{ row: HTMLElement, gridRow: number }>} [emptied] The rows that lost their cells since
   *   the last pass. They are the husks the table answers with for their grid rows from then on.
   * @returns {AriaCellsTable}
   */
  function holding(
    item: AriaCellsTable, treeRows: Array<[number, number]>, bandStart: number,
    emptied: Array<{ row: HTMLElement, gridRow: number }> = [],
  ): AriaCellsTable {
    let emptiedRows = emptied;
    const husks = new Map(emptied.map(({ row, gridRow }) => [gridRow, row]));

    item.getHuskRow = gridRow => husks.get(gridRow) ?? null;

    item.rowFilter = { renderedToSource: (index: number) => bandStart + index };
    item.getTreeRows = () => treeRows.map(([index, gridRow]) => ({
      row: item.TBODY!.children[index] as HTMLElement,
      gridRow,
    }));
    item.takeEmptiedRows = () => {
      const rows = emptiedRows;

      emptiedRows = [];

      return rows;
    };

    return item;
  }

  /**
   * Removes the cells of a body row, except its first `keptCells` ones: a husk.
   *
   * @param {AriaCellsTable} item The table.
   * @param {number} rowIndex The index of the row among the body's children.
   * @param {number} keptCells The number of cells the husk keeps.
   * @returns {HTMLElement}
   */
  function emptyRow(item: AriaCellsTable, rowIndex: number, keptCells: number): HTMLElement {
    const row = item.TBODY!.children[rowIndex] as HTMLElement;

    while (row.children.length > keptCells) {
      row.removeChild(row.lastElementChild!);
    }

    return row;
  }

  /**
   * Attaches the bodies of the tables to the document, so the ids resolve.
   *
   * @param {AriaCellsTable[]} tables The tables.
   * @returns {HTMLElement}
   */
  function attach(tables: AriaCellsTable[]): HTMLElement {
    const container = document.body.appendChild(document.createElement('div'));

    tables.forEach((item) => {
      container.appendChild(document.createElement('table')).appendChild(item.TBODY!);
    });

    return container;
  }

  /**
   * The ids the rows of the container list in `aria-owns` that name no element of the document.
   *
   * @param {HTMLElement} container The element that holds the tables.
   * @returns {string[]}
   */
  function missingOwnedIds(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll('[aria-owns]'))
      .flatMap(row => row.getAttribute('aria-owns')!.split(' '))
      .filter(id => document.getElementById(id) === null);
  }

  it('joins the rows the bodies list, by the grid rows they are listed with', () => {
    const grid = layout({ totalRows: 14, fixedRowsBottom: 2 });
    const tables = [
      holding(table('master', { rows: [0, 1, 10, 11], columns: [0, 1], rowHeaders: 1 }), [[2, 10], [3, 11]], 10),
      holding(table('inline_start', { rows: [0, 1, 10, 11], columns: [], rowHeaders: 1 }), [[2, 10], [3, 11]], 10),
    ];
    const [master, start] = tables;

    [0, 1].forEach((rowIndex) => {
      emptyRow(master, rowIndex, 0);
      emptyRow(start, rowIndex, 1);
    });
    reconcileAriaCells(tables, grid, 0, GUID);

    expect(owned(master.TBODY!.children[2], tables)).toEqual(['10:h0', '10:0', '10:1']);
    expect(owned(master.TBODY!.children[3], tables)).toEqual(['11:h0', '11:0', '11:1']);
    expect(exposed(master.TBODY).slice(2)).toEqual([['10:h0', '10:0', '10:1'], ['11:h0', '11:0', '11:1']]);
    expect(master.TBODY!.children[0].hasAttribute('aria-owns')).toBe(false);
    expect(master.TBODY!.children[1].hasAttribute('aria-owns')).toBe(false);
    expect(start.TBODY!.querySelectorAll('[aria-owns]').length).toBe(0);
  });

  it('gives the cells of the other table\'s kept row to the kept row of the leading table', () => {
    const tables = [
      holding(table('master', { rows: [10, 11, 2], columns: [0, 1], rowHeaders: 1 }), [[0, 10], [1, 11], [2, 2]], 10),
      holding(table('inline_start', { rows: [2, 10, 11], columns: [], rowHeaders: 1 }), [[1, 10], [2, 11], [0, 2]], 10),
    ];
    const [master, start] = tables;
    const container = attach(tables);

    reconcileAriaCells(tables, layout({ totalRows: 100 }), 0, GUID);

    const keptRow = master.TBODY!.children[2];
    const masterCells = Array.from(keptRow.querySelectorAll('td'));

    expect(owned(keptRow, tables)).toEqual(['2:h0', '2:0', '2:1']);
    expect(keptRow.getAttribute('aria-owns')!.split(' ').map(id => document.getElementById(id)))
      .toEqual([start.TBODY!.children[0].querySelector('th'), ...masterCells]);
    expect(owned(master.TBODY!.children[0], tables)).toEqual(['10:h0', '10:0', '10:1']);
    expect(owned(master.TBODY!.children[1], tables)).toEqual(['11:h0', '11:0', '11:1']);
    expect(missingOwnedIds(container)).toEqual([]);
    container.remove();
  });

  it('leaves a husk of the leading table the row headers the other table\'s husk keeps, and no cell that is gone', () => {
    const tables = [
      table('master', { rows: [0, 10, 11], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 10, 11], columns: [], rowHeaders: 1 }),
    ];
    const [master, start] = tables;
    const container = attach(tables);
    const grid = layout({ totalRows: 100 });
    const leadingRow = master.TBODY!.children[0] as HTMLElement;
    const startRow = start.TBODY!.children[0] as HTMLElement;

    reconcileAriaCells(tables, grid, 0, GUID);

    expect(owned(leadingRow, tables)).toEqual(['0:h0', '0:0', '0:1']);
    expect(missingOwnedIds(container)).toEqual([]);

    emptyRow(master, 0, 0);
    emptyRow(start, 0, 1);

    expect(missingOwnedIds(container).length).toBe(2);

    holding(master, [[1, 10], [2, 11]], 10, [{ row: leadingRow, gridRow: 0 }]);
    holding(start, [[1, 10], [2, 11]], 10, [{ row: startRow, gridRow: 0 }]);
    reconcileAriaCells(tables, grid, 0, GUID);

    // The husk is still the grid row, and its row header is the one the start clone's husk keeps.
    expect(leadingRow.getAttribute('aria-owns')).toBe(startRow.querySelector('th')!.id);
    expect(startRow.hasAttribute('aria-owns')).toBe(false);
    expect(missingOwnedIds(container)).toEqual([]);
    expect(owned(master.TBODY!.children[1], tables)).toEqual(['10:h0', '10:0', '10:1']);
    expect(owned(master.TBODY!.children[2], tables)).toEqual(['11:h0', '11:0', '11:1']);

    ['0:0', '0:1'].forEach((text) => {
      leadingRow.appendChild(document.createElement('td')).textContent = text;
    });
    leadingRow.insertBefore(document.createElement('th'), leadingRow.firstChild).textContent = '0:h0';
    holding(master, [[0, 0], [1, 10]], 0);
    holding(start, [[0, 0], [1, 10]], 0);
    reconcileAriaCells(tables, grid, 0, GUID);

    expect(owned(leadingRow, tables)).toEqual(['0:h0', '0:0', '0:1']);
    expect(missingOwnedIds(container)).toEqual([]);
    container.remove();
  });

  it('gives the leading husk its row headers when the other table empties its row on a later pass', () => {
    const tables = [
      table('master', { rows: [0, 10], columns: [0, 1], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 10], columns: [0], rowHeaders: 1 }),
    ];
    const [master, start] = tables;
    const container = attach(tables);
    const grid = layout({ totalRows: 100, fixedColumnsStart: 1 });
    const leadingRow = master.TBODY!.children[0] as HTMLElement;
    const startRow = start.TBODY!.children[0] as HTMLElement;

    reconcileAriaCells(tables, grid, 0, GUID);
    emptyRow(master, 0, 0);
    holding(master, [[1, 10]], 10, [{ row: leadingRow, gridRow: 0 }]);
    holding(start, [[0, 0], [1, 10]], 0);
    reconcileAriaCells(tables, grid, 0, GUID);

    // The start clone still holds the row's cells and is no husk yet: the leading husk lists nothing.
    expect(leadingRow.hasAttribute('aria-owns')).toBe(false);

    emptyRow(start, 0, 1);
    master.takeEmptiedRows = () => [];
    holding(start, [[1, 10]], 10, [{ row: startRow, gridRow: 0 }]);
    reconcileAriaCells(tables, grid, 0, GUID);

    expect(owned(leadingRow, tables)).toEqual(['0:h0']);
    expect(missingOwnedIds(container)).toEqual([]);
    container.remove();
  });

  it('takes the list off the husks when the start tables lead and the master\'s husk keeps no cell', () => {
    const tables = [
      table('master', { rows: [0, 10], columns: [0, 1, 2], rowHeaders: 1 }),
      table('inline_start', { rows: [0, 10], columns: [0, 1], rowHeaders: 1 }),
      table('inline_end', { rows: [0, 10], columns: [2] }),
    ];
    const [master, start] = tables;
    const container = attach(tables);
    const grid = layout({ totalRows: 100, totalColumns: 3, fixedColumnsStart: 2, fixedColumnsEnd: 1 });
    const leadingRow = start.TBODY!.children[0] as HTMLElement;

    reconcileAriaCells(tables, grid, 0, GUID);

    expect(owned(leadingRow, tables)).toEqual(['0:h0', '0:0', '0:1', '0:2']);

    emptyRow(start, 0, 1);
    holding(master, [[1, 10]], 10, [{ row: emptyRow(master, 0, 0), gridRow: 0 }]);
    holding(start, [[1, 10]], 10, [{ row: leadingRow, gridRow: 0 }]);
    reconcileAriaCells(tables, grid, 0, GUID);

    expect(leadingRow.hasAttribute('aria-owns')).toBe(false);
    expect(exposed(start.TBODY)[0]).toEqual(['0:h0']);
    container.remove();
  });

  it('reads the rows from the body\'s children again when the table lists none', () => {
    const tables = [
      holding(table('master', { rows: [10, 11], columns: [0, 1], rowHeaders: 1 }), [], 10),
      holding(table('inline_start', { rows: [10, 11], columns: [], rowHeaders: 1 }), [], 10),
    ];

    tables.forEach((item) => {
      item.getTreeRows = () => null;
    });
    reconcileAriaCells(tables, layout({ totalRows: 100 }), 0, GUID);

    expect(owned(tables[0].TBODY!.children[0], tables)).toEqual(['10:h0', '10:0', '10:1']);
    expect(owned(tables[0].TBODY!.children[1], tables)).toEqual(['11:h0', '11:0', '11:1']);
  });
});

describe('reconcileAriaTree', () => {
  const settings = (values: Record<string, unknown>) => ({
    getSetting: jest.fn((key: string, ...args: unknown[]) => {
      const value = ({ columnHeaders: [], guid: GUID, ...values } as Record<string, unknown>)[key];

      return typeof value === 'function' ? value(...args) : value;
    }),
  });

  it('does nothing for a grid that keeps its tables apart', () => {
    const tables = [table('master', { rows: [0], columns: [0, 1], rowHeaders: 1 })];
    const wtSettings = settings({});

    reconcileAriaTree(wtSettings, tables, null);

    expect(tables[0].TBODY!.querySelectorAll('[aria-hidden]').length).toBe(0);
    expect(wtSettings.getSetting).not.toHaveBeenCalled();
  });

  it('reads a host answer naming only the first cell as a block of one cell', () => {
    // Columns 0 and 1 of row 0 are one block that starts in the frozen column. A host that answers with
    // the first cell only (`[row, column]`) still names where the block starts.
    const grid = layout({ fixedColumnsStart: 1 });
    const build = () => {
      const tables = [
        table('master', { rows: [0], columns: [0, 1, 2], rowHeaders: 1 }),
        table('inline_start', { rows: [0], columns: [0], rowHeaders: 1 }),
      ];

      tables[1].TBODY!.querySelector('td')!.colSpan = 2;

      return tables;
    };
    const short = build();
    const full = build();

    reconcileAriaTree(settings({ onModifyGetCellCoords: (row: number, column: number) => (
      column <= 1 ? [0, 0] : [row, column]
    ) }), short, grid);
    reconcileAriaTree(settings({ onModifyGetCellCoords: (row: number, column: number) => (
      column <= 1 ? [0, 0, 0, 1] : [row, column, row, column]
    ) }), full, grid);

    // The master's slice of column 1 is a copy of the start clone's block either way.
    expect(isHiddenByAriaTree(short[0].TBODY!.querySelectorAll('td')[1])).toBe(true);
    expect(isHiddenByAriaTree(full[0].TBODY!.querySelectorAll('td')[1])).toBe(true);
    expect(owned(short[0].TBODY!.children[0], short)).toEqual(['0:h0', '0:0', '0:2']);
  });
});
