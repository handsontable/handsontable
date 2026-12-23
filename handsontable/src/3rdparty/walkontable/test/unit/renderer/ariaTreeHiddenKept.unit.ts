import { CellsRenderer } from 'walkontable/render/cells';
import { RowsRenderer } from 'walkontable/render/rows';
import { RowHeadersRenderer } from 'walkontable/render/rowHeaders';
import { ColumnHeaderRowsRenderer } from 'walkontable/render/columnHeaderRows';
import { ColumnHeadersRenderer } from 'walkontable/render/columnHeaders';
import { isHiddenByAriaTree, reconcileAriaCells } from 'walkontable/overlay/ariaCells';
import type { AriaCellsTable, AriaTreeLayout } from 'walkontable/overlay/ariaCells';
import type { TableRenderer } from 'walkontable/render/tableRenderer';

const GUID = 'ht_1';
const ROWS = 2;
const COLUMNS = 2;
const ROW_HEADERS = 1;

/**
 * A 6 by 5 grid with one row header column, one frozen top row and two frozen start columns.
 */
const LAYOUT: AriaTreeLayout = {
  totalRows: 6,
  totalColumns: 5,
  fixedRowsTop: 1,
  fixedRowsBottom: 0,
  fixedColumnsStart: 2,
  fixedColumnsEnd: 0,
  rowHeadersCount: ROW_HEADERS,
};

/**
 * Builds the body and the head of one table with the real renderers: two rows of one row header and two
 * cells, and one head row over the same columns. `reconcile()` runs the tree pass over it as the table of
 * the given name.
 *
 * @returns {object}
 */
function createFixture() {
  const tbody = document.createElement('tbody');
  const thead = document.createElement('thead');
  const state = { ariaEnabled: true, hiddenByRenderer: false };
  const rows = new RowsRenderer(tbody);
  const rowHeaders = new RowHeadersRenderer();
  const cells = new CellsRenderer();
  const columnHeaderRows = new ColumnHeaderRowsRenderer(thead);
  const columnHeaders = new ColumnHeadersRenderer();
  const table = {
    rootDocument: document,
    rowsToRender: ROWS,
    columnsToRender: COLUMNS,
    rowHeadersCount: ROW_HEADERS,
    columnHeadersCount: 1,
    rows,
    rowHeaders,
    cells,
    columnHeaderRows,
    columnHeaders,
    rowFilter: { offset: 0 },
    columnFilter: { offset: 0 },
    activeOverlayName: 'master',
    renderedRowToSource: (renderedRow: number) => renderedRow,
    renderedColumnToSource: (renderedColumn: number) => renderedColumn,
    shouldPaintCell: () => true,
    cellRenderer: (row: number, column: number, TD: HTMLElement) => {
      TD.textContent = `${row},${column}`;

      if (state.hiddenByRenderer) {
        TD.setAttribute('aria-hidden', 'true');
      }
    },
    rowHeaderFunctions: [(row: number, TH: HTMLElement) => {
      TH.textContent = `row ${row}`;
    }],
    columnHeaderFunctions: [(column: number, TH: HTMLElement) => {
      TH.textContent = `column ${column}`;
    }],
    isAriaEnabled: () => state.ariaEnabled,
    // A table on its own: the rows keep their roles whatever the tree pass decides for the cells.
    getAriaTreeLayout: () => null,
    hasColumnHeaders: () => true,
    getAriaColumnHeaderIdPrefix: () => '',
    getAriaColumnHeaderIndex: (visibleColumnIndex: number) => visibleColumnIndex + 1,
    getFixedColumnsStart: () => LAYOUT.fixedColumnsStart,
    getFirstFixedEndColumn: () => Infinity,
    ownsAriaColumnHeaderId: () => false,
    rowUtils: {
      deps: {
        getRowHeaders: () => new Array(ROW_HEADERS),
        getColumnHeaders: () => new Array(1),
      },
    },
    paintFromRow: 0,
    hasStableCellIdentity: () => false,
    isRowRecyclingAllowed: () => false,
    renderEpoch: 0,
  } as unknown as TableRenderer;

  [rows, rowHeaders, cells, columnHeaderRows, columnHeaders].forEach(renderer => renderer.setTable(table));

  return {
    tbody,
    thead,
    state,
    draw() {
      columnHeaderRows.render();
      columnHeaders.render();
      rows.render();
      rowHeaders.render();
      cells.render();
    },
    reconcile(name: string) {
      const tableOfPass: AriaCellsTable = {
        name,
        THEAD: thead,
        TBODY: tbody,
        rowFilter: { renderedToSource: (index: number) => index },
        columnFilter: { renderedToSource: (index: number) => index },
      };

      reconcileAriaCells([tableOfPass], LAYOUT, 1, GUID);
    },
    bodyCell(row: number, index: number) {
      return tbody.children[row].children[index] as HTMLElement;
    },
    headCell(index: number) {
      return thead.children[0].children[index] as HTMLElement;
    },
  };
}

describe('the aria-hidden the tree pass wrote, across a repaint', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('stays on a covered data cell (CellsRenderer)', () => {
    const { tbody, draw, reconcile, bodyCell } = createFixture();

    document.body.append(tbody);
    draw();
    // The frozen top row is the top tables' row: the inline-start clone's copy of it is covered.
    reconcile('inline_start');

    const covered = bodyCell(0, ROW_HEADERS);
    const exposed = bodyCell(1, ROW_HEADERS);

    expect(isHiddenByAriaTree(covered)).toBe(true);
    expect(covered.getAttribute('aria-hidden')).toBe('true');
    expect(exposed.hasAttribute('aria-hidden')).toBe(false);

    draw();

    expect(bodyCell(0, ROW_HEADERS)).toBe(covered);
    expect(covered.getAttribute('aria-hidden')).toBe('true');
    expect(covered.getAttribute('role')).toBe('gridcell');
    expect(exposed.hasAttribute('aria-hidden')).toBe(false);
  });

  it('stays on a covered row header (RowHeadersRenderer)', () => {
    const { tbody, draw, reconcile, bodyCell } = createFixture();

    document.body.append(tbody);
    draw();
    reconcile('inline_start');

    const covered = bodyCell(0, 0);
    const exposed = bodyCell(1, 0);

    expect(covered.nodeName).toBe('TH');
    expect(isHiddenByAriaTree(covered)).toBe(true);
    expect(covered.getAttribute('aria-hidden')).toBe('true');

    draw();

    expect(bodyCell(0, 0)).toBe(covered);
    expect(covered.getAttribute('aria-hidden')).toBe('true');
    expect(covered.getAttribute('role')).toBe('rowheader');
    expect(exposed.hasAttribute('aria-hidden')).toBe(false);
  });

  it('stays on a covered column header (ColumnHeadersRenderer)', () => {
    const { thead, draw, reconcile, headCell } = createFixture();

    document.body.append(thead);
    draw();
    // The frozen start columns' headers are the corner's: the top clone's copies of them are covered.
    reconcile('top');

    const covered = headCell(ROW_HEADERS);

    expect(isHiddenByAriaTree(covered)).toBe(true);
    expect(covered.getAttribute('aria-hidden')).toBe('true');

    draw();

    expect(headCell(ROW_HEADERS)).toBe(covered);
    expect(covered.getAttribute('aria-hidden')).toBe('true');
    expect(covered.getAttribute('role')).toBe('columnheader');
  });
});

describe('an aria-hidden the tree pass did not write, across a repaint', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is cleared from a data cell whose renderer wrote it on the previous paint', () => {
    const { tbody, draw, reconcile, bodyCell, state } = createFixture();

    document.body.append(tbody);
    state.hiddenByRenderer = true;
    draw();
    reconcile('inline_start');

    const exposed = bodyCell(1, ROW_HEADERS);

    expect(isHiddenByAriaTree(exposed)).toBe(false);
    expect(exposed.getAttribute('aria-hidden')).toBe('true');

    state.hiddenByRenderer = false;
    draw();

    expect(bodyCell(1, ROW_HEADERS)).toBe(exposed);
    expect(exposed.hasAttribute('aria-hidden')).toBe(false);
  });

  it('is cleared from a row header and from a column header', () => {
    const { tbody, thead, draw, reconcile, bodyCell, headCell } = createFixture();

    document.body.append(thead, tbody);
    draw();
    reconcile('inline_start');

    const rowHeader = bodyCell(1, 0);
    const columnHeader = headCell(ROW_HEADERS);

    expect(isHiddenByAriaTree(rowHeader)).toBe(false);
    expect(isHiddenByAriaTree(columnHeader)).toBe(false);

    rowHeader.setAttribute('aria-hidden', 'true');
    columnHeader.setAttribute('aria-hidden', 'true');
    draw();

    expect(rowHeader.hasAttribute('aria-hidden')).toBe(false);
    expect(columnHeader.hasAttribute('aria-hidden')).toBe(false);
  });
});
