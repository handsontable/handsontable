import { RowsRenderer } from 'walkontable/render/rows';
import { HUSK_BOX_SIZES } from 'walkontable/render/huskBoxes';
import { PERSISTED_ROW_CLASSNAME } from 'walkontable/render/persistedRow';
import type { TableRenderer } from 'walkontable/render/tableRenderer';
import type { HeldRowsMirror } from 'walkontable/render/heldRows';

const ROW_HEIGHT = 23;

interface TableState {
  offset: number;
  size: number;
  holdsRows: boolean;
  heldRowsMirror: HeldRowsMirror | null;
  keepsFocusedRow: boolean;
  partnerFocusedRow: number;
  cellViews: WeakMap<object, object>;
  rowHeaderViews: WeakMap<object, object>;
}

interface HeldTable {
  renderer: RowsRenderer;
  rootNode: HTMLElement;
  state: TableState;
  /**
   * Renders the band and gives every band row without cells the cells of its source row.
   */
  draw(offset: number, size: number): void;
  /**
   * The source rows of all the row elements the TBODY holds, the boxed ones included, in DOM order.
   */
  sources(): number[];
  /**
   * The row element that shows the source row.
   */
  rowOf(sourceRow: number): HTMLElement;
}

/**
 * Builds a rows renderer over a TBODY that is attached to the document.
 *
 * @param {string} overlay The name of the overlay the table belongs to.
 * @param {number} columns The number of data cells a filled row holds, after its one row header.
 * @returns {HeldTable}
 */
function createTable(overlay: string, columns: number): HeldTable {
  const table = document.createElement('table');
  const rootNode = document.createElement('tbody');

  table.appendChild(rootNode);
  document.body.appendChild(table);

  const renderer = new RowsRenderer(rootNode);
  const state: TableState = {
    offset: 0,
    size: 0,
    holdsRows: false,
    heldRowsMirror: null,
    keepsFocusedRow: true,
    partnerFocusedRow: -1,
    cellViews: new WeakMap(),
    rowHeaderViews: new WeakMap(),
  };

  renderer.setTable({
    cells: { orderViews: state.cellViews },
    rowHeaders: { orderViews: state.rowHeaderViews },
    rootDocument: document,
    activeOverlayName: overlay,
    rowHeadersCount: 1,
    columnsToRender: columns,
    keepsFilledRows: false,
    keptRowsFrom: 0,
    keptRowsTo: 0,
    renderEpoch: 0,
    get rowsToRender() {
      return state.size;
    },
    get holdsRows() {
      return state.holdsRows;
    },
    get heldRowsMirror() {
      return state.holdsRows ? state.heldRowsMirror : null;
    },
    get keepsFocusedRow() {
      return state.keepsFocusedRow;
    },
    get partnerFocusedRow() {
      return state.keepsFocusedRow ? state.partnerFocusedRow : -1;
    },
    rowOffset: (row: number) => row * ROW_HEIGHT,
    renderedRowToSource: (renderedRow: number) => state.offset + renderedRow,
    huskBoxSizes: HUSK_BOX_SIZES,
    isAriaEnabled: () => false,
    isRowRecyclingAllowed: () => true,
  } as unknown as TableRenderer);

  const draw = (offset: number, size: number) => {
    state.offset = offset;
    state.size = size;
    renderer.render();

    for (let index = 0; index < size; index++) {
      const tr = renderer.getRenderedNode(index) as HTMLElement;

      tr.dataset.source = `${offset + index}`;

      if (tr.firstElementChild === null) {
        const th = document.createElement('th');

        th.tabIndex = -1;
        th.textContent = `${offset + index + 1}`;
        tr.appendChild(th);
      }

      while (tr.childElementCount < columns + 1) {
        const td = document.createElement('td');

        td.tabIndex = -1;
        tr.appendChild(td);
      }
    }
  };

  return {
    renderer,
    rootNode,
    state,
    draw,
    sources: () => Array.from(rootNode.querySelectorAll('tr[data-source]'))
      .map(tr => Number((tr as HTMLElement).dataset.source)),
    rowOf: sourceRow => rootNode.querySelector(`tr[data-source="${sourceRow}"]`) as HTMLElement,
  };
}

/**
 * Draws one band on the master table and then on the table that mirrors it, the order a draw of the
 * grid renders them in. Each table is told which grid row holds the focus in the other one, as the draw
 * cycle tells them.
 *
 * @param {HeldTable} master The master table.
 * @param {HeldTable} clone The table with the row headers.
 * @param {number} offset The first source row of the band.
 * @param {number} size The number of rows of the band.
 * @param {boolean} holdsRows Whether the draw holds the rows.
 */
function drawBoth(master: HeldTable, clone: HeldTable, offset: number, size: number, holdsRows = true) {
  master.state.holdsRows = holdsRows;
  master.state.partnerFocusedRow = clone.renderer.getFocusedSourceRow();
  master.draw(offset, size);

  const heldBand = master.renderer.getHeldBand();

  clone.state.holdsRows = heldBand !== null;
  clone.state.partnerFocusedRow = master.renderer.getFocusedSourceRow();
  clone.state.heldRowsMirror = heldBand === null ? null : {
    start: heldBand.start,
    count: heldBand.rows.length,
  };
  clone.draw(offset, size);
}

describe('a table that mirrors the row hold of the master table', () => {
  let master: HeldTable;
  let clone: HeldTable;

  beforeEach(() => {
    master = createTable('master', 3);
    clone = createTable('inline_start', 0);
    drawBoth(master, clone, 0, 10, false);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should hold a row element for every row element of the master, in the same order', () => {
    for (let offset = 0; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);

      expect(master.sources().length).toBe(offset + 10);
      expect(clone.sources()).toEqual(master.sources());
    }
  });

  it('should keep the row header of a row the band left, the same element with its text, and nothing else of it', () => {
    drawBoth(master, clone, 0, 10);

    const header = clone.rowOf(4).firstElementChild;

    drawBoth(master, clone, 8, 10);

    expect(master.rowOf(4).childElementCount).toBe(0);
    expect(clone.rowOf(4).classList.contains('htHeldRow')).toBe(true);
    expect(clone.rowOf(4).childElementCount).toBe(1);
    expect(clone.rowOf(4).firstElementChild).toBe(header);
    expect(header!.tagName).toBe('TH');
    expect(header!.textContent).toBe('5');
    expect(clone.rowOf(4).style.height).toBe(`${ROW_HEIGHT}px`);
  });

  it('should drop the order views of a row the band left, so the removed cells are not kept in memory', () => {
    drawBoth(master, clone, 0, 10);

    const tables = [master, clone].map(table => ({
      views: [table.state.cellViews, table.state.rowHeaderViews],
      husked: table.rowOf(4),
      filled: table.rowOf(9),
    }));

    tables.forEach(({ views, husked, filled }) => views.forEach((map) => {
      map.set(husked, {});
      map.set(filled, {});
    }));
    drawBoth(master, clone, 8, 10);

    tables.forEach(({ views, husked, filled }) => views.forEach((map) => {
      expect(map.has(husked)).toBe(false);
      expect(map.has(filled)).toBe(true);
    }));
  });

  it('should hold the row header of a master row at the ordinal of that row among the row headers', () => {
    (master.rowOf(2).lastElementChild as HTMLElement).focus();

    for (let offset = 0; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);

      const headers = Array.from(clone.rootNode.querySelectorAll('th'));
      const masterRows = Array.from(master.rootNode.querySelectorAll('tr[data-source]')) as HTMLElement[];

      expect(headers.length).toBe(masterRows.length);

      masterRows.forEach((tr, ordinal) => {
        expect(headers[ordinal].textContent).toBe(`${Number(tr.dataset.source) + 1}`);
      });
    }
  });

  it('should keep the same row header element when the band comes back to a row', () => {
    drawBoth(master, clone, 0, 10);

    const row = clone.rowOf(4);
    const header = row.firstElementChild;

    drawBoth(master, clone, 8, 10);
    drawBoth(master, clone, 0, 10);

    expect(clone.rowOf(4)).toBe(row);
    expect(row.firstElementChild).toBe(header);
    expect(row.style.height).toBe('');
  });

  it('should keep the focused row of the master filled and out of a box, and its row header in the mirror too', () => {
    drawBoth(master, clone, 0, 10);
    (master.rowOf(0).lastElementChild as HTMLElement).focus();

    const header = clone.rowOf(0).firstElementChild;

    for (let offset = 3; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);
    }

    expect(master.rowOf(0).parentNode).toBe(master.rootNode);
    expect(master.rowOf(0).childElementCount).toBe(4);
    expect(master.sources()[0]).toBe(0);
    expect(clone.sources()).toEqual(master.sources());
    expect(clone.rowOf(0).parentNode).toBe(clone.rootNode);
    expect(clone.rowOf(0).firstElementChild).toBe(header);
    expect(clone.rowOf(0).style.height).toBe('');
    expect(clone.renderer.isRowKeptOutsideBand(clone.rowOf(0))).toBe(true);
    expect(clone.renderer.takeEmptiedRows().some(({ row }) => row === clone.rowOf(0))).toBe(false);
    expect(master.rowOf(1).parentNode).not.toBe(master.rootNode);
    expect(clone.rowOf(1).parentNode).not.toBe(clone.rootNode);
  });

  it('should keep the master row filled when the focus is in the row header of the mirror', () => {
    drawBoth(master, clone, 0, 10);
    (clone.rowOf(2).firstElementChild as HTMLElement).focus();

    const cells = Array.from(master.rowOf(2).children);

    for (let offset = 3; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);
    }

    expect(clone.renderer.getFocusedSourceRow()).toBe(2);
    expect(master.renderer.getFocusedSourceRow()).toBe(-1);
    expect(master.rowOf(2).parentNode).toBe(master.rootNode);
    expect(Array.from(master.rowOf(2).children)).toEqual(cells);
    expect(master.renderer.isRowKeptOutsideBand(master.rowOf(2))).toBe(true);
    expect(clone.rowOf(2).parentNode).toBe(clone.rootNode);
    expect(document.activeElement).toBe(clone.rowOf(2).firstElementChild);
    expect(master.rowOf(1).childElementCount).toBe(0);
    expect(master.rowOf(3).childElementCount).toBe(0);
    expect(clone.sources()).toEqual(master.sources());
  });

  it('should empty the row both tables kept once the focus left it, on the next draw of the hold', () => {
    drawBoth(master, clone, 0, 10);
    (master.rowOf(0).lastElementChild as HTMLElement).focus();
    drawBoth(master, clone, 8, 10);
    master.renderer.takeEmptiedRows();
    clone.renderer.takeEmptiedRows();

    (master.rowOf(0).lastElementChild as HTMLElement).blur();
    drawBoth(master, clone, 9, 10);

    expect(master.rowOf(0).childElementCount).toBe(0);
    expect(master.rowOf(0).parentNode).not.toBe(master.rootNode);
    expect(clone.rowOf(0).childElementCount).toBe(1);
    expect(clone.rowOf(0).parentNode).not.toBe(clone.rootNode);
    expect(master.renderer.takeEmptiedRows())
      .toEqual([{ row: master.rowOf(8), gridRow: 8 }, { row: master.rowOf(0), gridRow: 0 }]);
    expect(master.renderer.getHuskRow(0)).toBe(master.rowOf(0));
    expect(clone.renderer.getHuskRow(0)).toBe(clone.rowOf(0));
    expect(master.renderer.getHuskRow(9)).toBe(null);
    expect(clone.sources()).toEqual(master.sources());
  });

  it('should keep the focused row as a persisted row in both tables when the hold ends, and release it on the ' +
     'render after the focus left it', () => {
    drawBoth(master, clone, 0, 10);
    (master.rowOf(0).lastElementChild as HTMLElement).focus();

    const masterRow = master.rowOf(0);
    const cloneRow = clone.rowOf(0);

    for (let offset = 3; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);
    }

    drawBoth(master, clone, 30, 10, false);

    expect(master.renderer.getPersistedRow()).toEqual({ element: masterRow, sourceRow: 0, leading: true });
    expect(clone.renderer.getPersistedRow()).toEqual({ element: cloneRow, sourceRow: 0, leading: true });
    expect(masterRow.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(true);
    expect(cloneRow.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(true);
    expect(masterRow.classList.contains('htHeldRow')).toBe(false);
    expect(masterRow.childElementCount).toBe(4);
    expect(cloneRow.childElementCount).toBe(1);
    expect(master.sources()).toEqual([0, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39]);
    expect(clone.sources()).toEqual(master.sources());
    expect(document.activeElement).toBe(masterRow.lastElementChild);

    drawBoth(master, clone, 33, 10, false);

    expect(master.rootNode.firstElementChild).toBe(masterRow);
    expect(clone.rootNode.firstElementChild).toBe(cloneRow);

    (masterRow.lastElementChild as HTMLElement).blur();

    expect(cloneRow.isConnected).toBe(true);

    drawBoth(master, clone, 34, 10, false);

    expect(masterRow.isConnected).toBe(false);
    expect(cloneRow.isConnected).toBe(false);
    expect(master.renderer.getPersistedRow()).toBe(null);
    expect(clone.renderer.getPersistedRow()).toBe(null);
    expect(clone.sources()).toEqual(master.sources());
    expect(master.sources().length).toBe(10);
  });

  it('should remove the rows that leave the band at its end, so no husk stands after the band', () => {
    drawBoth(master, clone, 0, 10);
    drawBoth(master, clone, 10, 10);

    const removed = [master.rowOf(16), clone.rowOf(16)];

    drawBoth(master, clone, 4, 10);

    expect(master.sources()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(clone.sources()).toEqual(master.sources());
    expect(removed.map(row => row.isConnected)).toEqual([false, false]);
    expect(master.rootNode.lastElementChild).toBe(master.renderer.getRenderedNode(9));
    expect(clone.rootNode.lastElementChild).toBe(clone.renderer.getRenderedNode(9));
    expect(master.renderer.getHeldBand()!.rows.length).toBe(14);
    expect(Array.from(master.rootNode.querySelectorAll('.htHeldRow'), row => row.getAttribute('data-source')))
      .toEqual(['0', '1', '2', '3']);
  });

  it('should keep the focused row among the rows that leave the band at its end as a persisted row after the ' +
     'band, in both tables', () => {
    drawBoth(master, clone, 0, 10);
    drawBoth(master, clone, 10, 10);

    const masterRow = master.rowOf(16);
    const cloneRow = clone.rowOf(16);

    (masterRow.lastElementChild as HTMLElement).focus();
    drawBoth(master, clone, 4, 10);

    expect(master.sources()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16]);
    expect(clone.sources()).toEqual(master.sources());
    expect(master.rootNode.lastElementChild).toBe(masterRow);
    expect(clone.rootNode.lastElementChild).toBe(cloneRow);
    expect(master.renderer.getPersistedRow()).toEqual({ element: masterRow, sourceRow: 16, leading: false });
    expect(clone.renderer.getPersistedRow()).toEqual({ element: cloneRow, sourceRow: 16, leading: false });
    expect(masterRow.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(true);
    expect(masterRow.classList.contains('htHeldRow')).toBe(false);
    expect(masterRow.childElementCount).toBe(4);
    expect(master.renderer.getHeldBand()!.rows.includes(masterRow)).toBe(false);
    expect(document.activeElement).toBe(masterRow.lastElementChild);

    drawBoth(master, clone, 10, 10);

    expect(master.rowOf(16)).toBe(masterRow);
    expect(clone.rowOf(16)).toBe(cloneRow);
    expect(master.renderer.getRenderedNode(6)).toBe(masterRow);
    expect(clone.renderer.getRenderedNode(6)).toBe(cloneRow);
    expect(master.renderer.getPersistedRow()).toBe(null);
    expect(clone.renderer.getPersistedRow()).toBe(null);
    expect(masterRow.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
    expect(master.sources().length).toBe(20);
    expect(master.sources()).toEqual([...master.sources()].sort((first, second) => first - second));
    expect(clone.sources()).toEqual(master.sources());
  });

  it('should take the kept row back into the band when the master does', () => {
    drawBoth(master, clone, 0, 10);
    (master.rowOf(0).lastElementChild as HTMLElement).focus();

    const row = clone.rowOf(0);

    for (let offset = 3; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);
    }

    for (let offset = 27; offset >= 0; offset -= 3) {
      drawBoth(master, clone, offset, 10);
      expect(clone.sources()).toEqual(master.sources());
    }

    expect(clone.rowOf(0)).toBe(row);
    expect(row.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
  });

  it('should hold only the band when the master ends the hold', () => {
    for (let offset = 0; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);
    }

    drawBoth(master, clone, 30, 10, false);

    expect(clone.sources()).toEqual([30, 31, 32, 33, 34, 35, 36, 37, 38, 39]);
    expect(clone.rootNode.querySelector('.htHeldRow')).toBe(null);
  });

  it('should end the hold without a live range and without detaching a row of the band', () => {
    for (let offset = 0; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);
    }

    const masterBand = Array.from(master.rootNode.children).slice(-10);
    const cloneBand = Array.from(clone.rootNode.children).slice(-10);
    const createRange = jest.spyOn(document, 'createRange');
    const detached: Node[] = [];
    const observer = new MutationObserver((records) => {
      records.forEach(record => detached.push(...Array.from(record.removedNodes)));
    });

    observer.observe(master.rootNode, { childList: true });
    observer.observe(clone.rootNode, { childList: true });
    drawBoth(master, clone, 30, 10, false);
    observer.takeRecords().forEach(record => detached.push(...Array.from(record.removedNodes)));
    observer.disconnect();

    expect(createRange).not.toHaveBeenCalled();
    expect(Array.from(master.rootNode.children)).toEqual(masterBand);
    expect(Array.from(clone.rootNode.children)).toEqual(cloneBand);
    expect(detached.length).toBe(2);
    expect(detached.every(node => (node as Element).classList.contains('htHuskRun'))).toBe(true);
    expect(detached.some(node => masterBand.includes(node as Element) || cloneBand.includes(node as Element)))
      .toBe(false);

    createRange.mockRestore();
  });
});

describe('the focused row of a row hold', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should be reported as kept outside the band only while the band is away from it', () => {
    const master = createTable('master', 3);

    master.draw(0, 10);
    master.state.holdsRows = true;
    master.draw(0, 10);

    const row = master.rowOf(0);

    (row.lastElementChild as HTMLElement).focus();
    master.draw(0, 10);

    expect(master.renderer.isRowKeptOutsideBand(row)).toBe(false);

    master.draw(8, 10);

    expect(row.childElementCount).toBe(4);
    expect(master.renderer.isRowKeptOutsideBand(row)).toBe(true);
    expect(master.renderer.isRowKeptOutsideBand(master.rowOf(1))).toBe(false);
    expect(master.renderer.isRowKeptOutsideBand(null)).toBe(false);

    master.draw(0, 10);

    expect(master.renderer.isRowKeptOutsideBand(row)).toBe(false);
  });
});

describe('the rows a row hold reports for the accessibility tree', () => {
  let master: HeldTable;

  beforeEach(() => {
    master = createTable('master', 3);
    master.draw(0, 10);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should report no list while the TBODY holds exactly the band', () => {
    expect(master.renderer.getTreeRows()).toBe(null);

    master.draw(4, 10);

    expect(master.renderer.getTreeRows()).toBe(null);
    expect(master.renderer.takeEmptiedRows()).toEqual([]);
  });

  it('should list the rows of the band with their grid rows, and no husk', () => {
    master.state.holdsRows = true;
    master.draw(0, 10);
    master.draw(6, 10);

    const treeRows = master.renderer.getTreeRows()!;

    expect(treeRows.map(({ gridRow }) => gridRow)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(treeRows.map(({ row }) => row)).toEqual(treeRows.map(({ gridRow }) => master.rowOf(gridRow)));
    expect(treeRows.every(({ row }) => row.childElementCount === 4)).toBe(true);
  });

  it('should list the row kept for the focus before the band after the rows of the band', () => {
    master.state.holdsRows = true;
    master.draw(0, 10);
    (master.rowOf(2).lastElementChild as HTMLElement).focus();
    master.draw(6, 10);

    const treeRows = master.renderer.getTreeRows()!;

    expect(treeRows.map(({ gridRow }) => gridRow)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 2]);
    expect(treeRows[10].row).toBe(master.rowOf(2));

    master.draw(0, 10);

    expect(master.renderer.getTreeRows()!.map(({ gridRow }) => gridRow)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('should list the row persisted after the band, and go back to no list when the hold has ended and the ' +
     'row is released', () => {
    master.state.holdsRows = true;
    master.draw(0, 10);
    master.draw(10, 10);
    (master.rowOf(17).lastElementChild as HTMLElement).focus();
    master.draw(3, 10);

    expect(master.renderer.getTreeRows()!.map(({ gridRow }) => gridRow))
      .toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 17]);

    master.state.holdsRows = false;
    master.draw(3, 10);

    const treeRows = master.renderer.getTreeRows()!;

    expect(treeRows.map(({ gridRow }) => gridRow)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 17]);
    expect(treeRows[10].row).toBe(master.renderer.getPersistedRow()!.element);
    expect(treeRows[0].row).toBe(master.rootNode.firstElementChild);

    (document.activeElement as HTMLElement).blur();
    master.draw(3, 10);

    expect(master.renderer.getTreeRows()).toBe(null);
  });

  it('should hand over the rows that became husks since the last call, once', () => {
    master.state.holdsRows = true;
    master.draw(0, 10);

    expect(master.renderer.takeEmptiedRows()).toEqual([]);

    master.draw(3, 10);

    const emptied = master.renderer.takeEmptiedRows();

    expect(emptied.map(({ row }) => Number(row.dataset.source))).toEqual([0, 1, 2]);
    expect(emptied.map(({ gridRow }) => gridRow)).toEqual([0, 1, 2]);
    expect(emptied.every(({ row }) => row.childElementCount === 0)).toBe(true);
    expect(emptied.map(({ gridRow }) => master.renderer.getHuskRow(gridRow))).toEqual(emptied.map(({ row }) => row));
    expect(master.renderer.getHuskRow(3)).toBe(null);
    expect(master.renderer.takeEmptiedRows()).toEqual([]);

    master.draw(5, 10);
    master.draw(1, 10);

    expect(master.renderer.takeEmptiedRows().map(({ row }) => Number(row.dataset.source))).toEqual([3, 4]);
    expect(master.renderer.getHuskRow(1)).toBe(null);
  });
});
