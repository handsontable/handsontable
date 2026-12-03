import { RowsRenderer } from 'walkontable/render/rows';
import { PERSISTED_ROW_CLASSNAME } from 'walkontable/render/persistedRow';
import type { TableRenderer } from 'walkontable/render/tableRenderer';
import type { HeldRowsMirror } from 'walkontable/render/heldRows';

const ROW_HEIGHT = 23;

interface TableState {
  offset: number;
  size: number;
  holdsRows: boolean;
  maxHuskRows: number;
  heldRowsMirror: HeldRowsMirror | null;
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
   * The source rows of all the row elements of the TBODY, in DOM order.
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
  const state: TableState = { offset: 0, size: 0, holdsRows: false, maxHuskRows: Infinity, heldRowsMirror: null };

  renderer.setTable({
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
    get maxHuskRows() {
      return state.maxHuskRows;
    },
    get heldRowsMirror() {
      return state.holdsRows ? state.heldRowsMirror : null;
    },
    rowOffset: (row: number) => row * ROW_HEIGHT,
    renderedRowToSource: (renderedRow: number) => state.offset + renderedRow,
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
        tr.appendChild(document.createElement('th'));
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
    sources: () => Array.from(rootNode.children).map(tr => Number((tr as HTMLElement).dataset.source)),
    rowOf: sourceRow => rootNode.querySelector(`tr[data-source="${sourceRow}"]`) as HTMLElement,
  };
}

/**
 * Draws one band on the master table and then on the table that mirrors it, the order a draw of the
 * grid renders them in.
 *
 * @param {HeldTable} master The master table.
 * @param {HeldTable} clone The table with the row headers.
 * @param {number} offset The first source row of the band.
 * @param {number} size The number of rows of the band.
 * @param {boolean} holdsRows Whether the draw holds the rows.
 */
function drawBoth(master: HeldTable, clone: HeldTable, offset: number, size: number, holdsRows = true) {
  master.state.holdsRows = holdsRows;
  master.draw(offset, size);

  const heldBand = master.renderer.getHeldBand();

  clone.state.holdsRows = heldBand !== null;
  clone.state.heldRowsMirror = heldBand === null ? null : {
    start: heldBand.start,
    count: heldBand.rows.length,
    persistedRow: master.renderer.getPersistedRow()?.sourceRow ?? null,
    keptRow: master.renderer.getRowKeptOutsideBand(),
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

  it('should keep nothing but the row element of a row the band left', () => {
    drawBoth(master, clone, 0, 10);
    drawBoth(master, clone, 8, 10);

    expect(master.rowOf(4).childNodes.length).toBe(0);
    expect(clone.rowOf(4).childNodes.length).toBe(0);
    expect(clone.rowOf(4).style.height).toBe(`${ROW_HEIGHT}px`);
    expect(clone.rowOf(4).classList.contains('htHeldRow')).toBe(true);
  });

  it('should hold no row header in any row the master holds without cells', () => {
    for (let offset = 0; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);

      const masterRows = Array.from(master.rootNode.children);
      const cloneRows = Array.from(clone.rootNode.children);

      expect(cloneRows.map(tr => tr.childElementCount > 0)).toEqual(masterRows.map(tr => tr.childElementCount > 0));
    }
  });

  it('should fill the same row element again when the band comes back to a row', () => {
    drawBoth(master, clone, 0, 10);

    const row = clone.rowOf(4);

    drawBoth(master, clone, 8, 10);
    drawBoth(master, clone, 0, 10);

    expect(clone.rowOf(4)).toBe(row);
    expect(row.childElementCount).toBe(1);
    expect(row.firstElementChild!.tagName).toBe('TH');
    expect(row.style.height).toBe('');
    expect(row.classList.contains('htHeldRow')).toBe(false);
  });

  it('should keep the row header of the row whose cells the master keeps for the focus', () => {
    drawBoth(master, clone, 0, 10);
    (master.rowOf(2).lastElementChild as HTMLElement).focus();

    const header = clone.rowOf(2).firstElementChild;

    drawBoth(master, clone, 8, 10);

    expect(master.rowOf(2).childElementCount).toBe(4);
    expect(clone.rowOf(2).childElementCount).toBe(1);
    expect(clone.rowOf(2).firstElementChild).toBe(header);
    expect(clone.rowOf(2).style.height).toBe(`${ROW_HEIGHT}px`);
    expect(clone.rowOf(1).childNodes.length).toBe(0);
    expect(clone.rowOf(3).childNodes.length).toBe(0);
  });

  it('should remove that row header once the focus left the row in the master', () => {
    drawBoth(master, clone, 0, 10);
    (master.rowOf(2).lastElementChild as HTMLElement).focus();
    drawBoth(master, clone, 8, 10);
    (master.rowOf(12).lastElementChild as HTMLElement).focus();
    drawBoth(master, clone, 9, 10);

    expect(master.rowOf(2).childNodes.length).toBe(0);
    expect(clone.rowOf(2).childNodes.length).toBe(0);
    expect(clone.sources()).toEqual(master.sources());
  });

  it('should keep the kept row header when the band comes back to the focused row', () => {
    drawBoth(master, clone, 0, 10);
    (master.rowOf(2).lastElementChild as HTMLElement).focus();

    const header = clone.rowOf(2).firstElementChild;

    drawBoth(master, clone, 8, 10);
    drawBoth(master, clone, 0, 10);

    expect(clone.rowOf(2).firstElementChild).toBe(header);
    expect(clone.rowOf(2).style.height).toBe('');

    (master.rowOf(5).lastElementChild as HTMLElement).focus();
    drawBoth(master, clone, 8, 10);

    expect(clone.rowOf(2).childNodes.length).toBe(0);
    expect(clone.rowOf(5).childElementCount).toBe(1);
  });

  it('should remove the rows the husk cap removed from the master', () => {
    master.state.maxHuskRows = 5;

    for (let offset = 0; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);
    }

    expect(master.sources().length).toBeLessThan(40);
    expect(clone.sources()).toEqual(master.sources());
  });

  it('should keep a row for the focused row the husk cap left in the master as a persisted row', () => {
    master.state.maxHuskRows = 5;
    drawBoth(master, clone, 0, 10);
    (master.rowOf(0).lastElementChild as HTMLElement).focus();

    for (let offset = 3; offset <= 30; offset += 3) {
      drawBoth(master, clone, offset, 10);
    }

    expect(master.rowOf(0).classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(true);
    expect(master.sources()[0]).toBe(0);
    expect(clone.sources()).toEqual(master.sources());
    expect(clone.rowOf(0).classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(true);
    expect(clone.rowOf(0).childElementCount).toBe(1);
  });

  it('should take the kept row back into the band when the master does', () => {
    master.state.maxHuskRows = 5;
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

    const masterBand = Array.from(master.rootNode.children).slice(30);
    const cloneBand = Array.from(clone.rootNode.children).slice(30);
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
    expect(detached.length).toBe(60);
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
