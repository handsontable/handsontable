import { RowsRenderer } from 'walkontable/render/rows';
import { PERSISTED_ROW_CLASSNAME } from 'walkontable/render/persistedRow';
import type { TableRenderer } from 'walkontable/render/tableRenderer';

interface Fixture {
  renderer: RowsRenderer;
  rootNode: HTMLElement;
  state: {
    offset: number;
    size: number;
    recyclable: boolean;
    renderEpoch: number;
    keepsFocusedRow: boolean;
    partnerFocusedRow: number;
  };
  /**
   * Renders the band and paints every band row with the source row of its position.
   */
  draw(offset: number, size: number, recyclable?: boolean): void;
  /**
   * The source rows the band rows show, in DOM order.
   */
  bandSources(): number[];
  /**
   * The source rows all the rows of the TBODY show, in DOM order.
   */
  allSources(): number[];
  /**
   * Gives the browser focus to the cell of the row that shows the source row.
   */
  focusRow(sourceRow: number): HTMLElement;
  /**
   * The TR elements that were removed from or inserted into the TBODY since the fixture was built.
   */
  movedRows: Set<Node>;
}

/**
 * Builds a rows renderer of a table that keeps its focused row, over a TBODY that is attached to the
 * document.
 *
 * @returns {Fixture}
 */
function createFixture(): Fixture {
  const table = document.createElement('table');
  const rootNode = document.createElement('tbody');

  table.appendChild(rootNode);
  document.body.appendChild(table);

  const renderer = new RowsRenderer(rootNode);
  const state = {
    offset: 0,
    size: 0,
    recyclable: true,
    renderEpoch: 0,
    keepsFocusedRow: true,
    partnerFocusedRow: -1,
  };
  const movedRows = new Set<Node>();

  renderer.setTable({
    rootDocument: document,
    activeOverlayName: 'master',
    get keepsFocusedRow() {
      return state.keepsFocusedRow;
    },
    get partnerFocusedRow() {
      return state.keepsFocusedRow ? state.partnerFocusedRow : -1;
    },
    get rowsToRender() {
      return state.size;
    },
    renderedRowToSource: (renderedRow: number) => state.offset + renderedRow,
    isAriaEnabled: () => false,
    isRowRecyclingAllowed: () => state.recyclable,
    get renderEpoch() {
      return state.renderEpoch;
    },
  } as unknown as TableRenderer);

  const { removeChild, insertBefore, appendChild } = rootNode;

  rootNode.removeChild = <T extends Node>(node: T): T => {
    movedRows.add(node);

    return removeChild.call(rootNode, node) as T;
  };
  rootNode.insertBefore = <T extends Node>(node: T, child: Node | null): T => {
    movedRows.add(node);

    return insertBefore.call(rootNode, node, child) as T;
  };
  rootNode.appendChild = <T extends Node>(node: T): T => {
    movedRows.add(node);

    return appendChild.call(rootNode, node) as T;
  };

  const isPersisted = (tr: Element) => tr.classList.contains(PERSISTED_ROW_CLASSNAME);
  const sourceOf = (tr: Element) => Number((tr as HTMLElement).dataset.source);
  const draw = (offset: number, size: number, recyclable = true) => {
    state.offset = offset;
    state.size = size;
    state.recyclable = recyclable;
    renderer.render();

    for (let index = 0; index < size; index++) {
      const tr = renderer.getRenderedNode(index) as HTMLElement;

      if (tr.firstElementChild === null) {
        const td = document.createElement('td');

        td.tabIndex = -1;
        tr.appendChild(td);
      }

      tr.dataset.source = String(offset + index);
      (tr.firstElementChild as HTMLElement).textContent = `row ${offset + index}`;
    }
  };

  return {
    renderer,
    rootNode,
    state,
    draw,
    movedRows,
    bandSources: () => Array.from(rootNode.children).filter(tr => !isPersisted(tr)).map(sourceOf),
    allSources: () => Array.from(rootNode.children).map(sourceOf),
    focusRow: (sourceRow: number) => {
      const tr = Array.from(rootNode.children).find(row => sourceOf(row) === sourceRow) as HTMLElement;

      (tr.firstElementChild as HTMLElement).focus();

      return tr;
    },
  };
}

/**
 * Returns the consecutive numbers from `start`.
 *
 * @param {number} start The first number.
 * @param {number} count How many numbers.
 * @returns {number[]}
 */
function range(start: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => start + index);
}

describe('RowsRenderer focused row', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should not move the focused row, nor give it another row, while its row stays in a band that scrolls', () => {
    const { rootNode, draw, focusRow, movedRows, bandSources, renderer } = createFixture();

    draw(0, 10);

    const focused = focusRow(5);
    const others = Array.from(rootNode.children);

    movedRows.clear();
    draw(3, 10);

    expect(movedRows.has(focused)).toBe(false);
    expect(renderer.getRenderedNode(2)).toBe(focused);
    expect(rootNode.children[0]).toBe(others[3]);
    expect(rootNode.children[6]).toBe(others[9]);
    expect(bandSources()).toEqual(range(3, 10));

    draw(1, 10);

    expect(movedRows.has(focused)).toBe(false);
    expect(renderer.getRenderedNode(4)).toBe(focused);
    expect(focused.textContent).toBe('row 5');
    expect(document.activeElement).toBe(focused.firstElementChild);
    expect(rootNode.childElementCount).toBe(10);
  });

  it('should keep the focused row at its index on a draw that does not recycle rows', () => {
    const { draw, focusRow, movedRows, renderer, bandSources } = createFixture();

    draw(0, 10);

    const focused = focusRow(5);

    movedRows.clear();
    draw(3, 10, false);

    expect(movedRows.has(focused)).toBe(false);
    expect(renderer.getRenderedNode(2)).toBe(focused);
    expect(focused.textContent).toBe('row 5');
    expect(bandSources()).toEqual(range(3, 10));
  });

  it('should keep the focused row before the band when the band shrinks and moves below its row', () => {
    const { rootNode, draw, focusRow, movedRows, renderer, bandSources, allSources } = createFixture();

    draw(0, 16);

    const focused = focusRow(0);
    const others = Array.from(rootNode.children);

    movedRows.clear();
    draw(10, 8);

    expect(movedRows.has(focused)).toBe(false);
    expect(rootNode.firstElementChild).toBe(focused);
    expect(focused.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(true);
    expect(focused.isConnected).toBe(true);
    expect(focused.textContent).toBe('row 0');
    expect(document.activeElement).toBe(focused.firstElementChild);
    expect(renderer.getPersistedRow()).toEqual({ element: focused, sourceRow: 0, leading: true });
    expect(renderer.getRenderedNode(0)).toBe(others[10]);
    expect(renderer.getRenderedNode(5)).toBe(others[15]);
    expect(bandSources()).toEqual(range(10, 8));
    expect(allSources()).toEqual([0, ...range(10, 8)]);
  });

  it('should keep the focused row after the band when the band moves above its row', () => {
    const { rootNode, draw, focusRow, movedRows, renderer, bandSources } = createFixture();

    draw(10, 10);

    const focused = focusRow(18);
    const others = Array.from(rootNode.children);

    movedRows.clear();
    draw(4, 10);

    expect(movedRows.has(focused)).toBe(false);
    expect(rootNode.lastElementChild).toBe(focused);
    expect(focused.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(true);
    expect(focused.textContent).toBe('row 18');
    expect(renderer.getPersistedRow()).toEqual({ element: focused, sourceRow: 18, leading: false });
    expect(renderer.getRenderedNode(6)).toBe(others[0]);
    expect(renderer.getRenderedNode(9)).toBe(others[3]);
    expect(bandSources()).toEqual(range(4, 10));
    expect(rootNode.childElementCount).toBe(11);
  });

  it('should keep a persisted row through every later draw, with the band rows recycled behind it', () => {
    const { rootNode, draw, focusRow, movedRows, bandSources, renderer } = createFixture();

    draw(0, 10);

    const focused = focusRow(0);

    draw(20, 10);

    const band = Array.from(rootNode.children).slice(1);

    movedRows.clear();
    draw(23, 10);
    draw(23, 14);
    draw(500, 10);
    draw(500, 10, false);

    expect(movedRows.has(focused)).toBe(false);
    expect(rootNode.firstElementChild).toBe(focused);
    expect(focused.textContent).toBe('row 0');
    expect(document.activeElement).toBe(focused.firstElementChild);
    expect(bandSources()).toEqual(range(500, 10));
    expect(rootNode.childElementCount).toBe(11);
    expect(renderer.getRenderedNode(0)).not.toBe(focused);
    expect(band.includes(focused)).toBe(false);
  });

  it('should move a persisted row to the other side when the band jumps over its row', () => {
    const { rootNode, draw, focusRow, movedRows, renderer, allSources } = createFixture();

    draw(45, 10);

    const focused = focusRow(50);

    draw(80, 10);
    expect(rootNode.firstElementChild).toBe(focused);

    movedRows.clear();
    draw(10, 10);

    expect(movedRows.has(focused)).toBe(false);
    expect(rootNode.lastElementChild).toBe(focused);
    expect(renderer.getPersistedRow()).toEqual({ element: focused, sourceRow: 50, leading: false });
    expect(allSources()).toEqual([...range(10, 10), 50]);
  });

  it('should make a persisted row a band row again, at its index, when the band reaches back to its row', () => {
    const { rootNode, draw, focusRow, movedRows, renderer, allSources } = createFixture();

    draw(0, 10);

    const focused = focusRow(2);

    draw(5, 10);
    expect(renderer.getPersistedRow()?.leading).toBe(true);

    movedRows.clear();
    draw(1, 10);

    expect(movedRows.has(focused)).toBe(false);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(focused.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
    expect(renderer.getRenderedNode(1)).toBe(focused);
    expect(rootNode.childElementCount).toBe(10);
    expect(allSources()).toEqual(range(1, 10));
    expect(document.activeElement).toBe(focused.firstElementChild);
  });

  it('should make a persisted row a band row again when the band reaches forward to its row', () => {
    const { rootNode, draw, focusRow, movedRows, renderer, allSources } = createFixture();

    draw(10, 10);

    const focused = focusRow(14);

    draw(0, 10);
    expect(renderer.getPersistedRow()?.leading).toBe(false);

    movedRows.clear();
    draw(6, 10);

    expect(movedRows.has(focused)).toBe(false);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(renderer.getRenderedNode(8)).toBe(focused);
    expect(rootNode.childElementCount).toBe(10);
    expect(allSources()).toEqual(range(6, 10));
  });

  it('should keep a persisted row after the focus moved to another element, until the next render', () => {
    const { rootNode, draw, focusRow, renderer, allSources } = createFixture();

    draw(0, 10);

    const focused = focusRow(0);

    draw(20, 10);
    expect(rootNode.childElementCount).toBe(11);

    const next = focusRow(24);

    expect(focused.isConnected).toBe(true);
    expect(renderer.getPersistedRow()?.element).toBe(focused);

    draw(21, 10);

    expect(focused.isConnected).toBe(false);
    expect(focused.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(allSources()).toEqual(range(21, 10));
    expect(renderer.getRenderedNode(3)).toBe(next);
    expect(document.activeElement).toBe(next.firstElementChild);
  });

  it('should remove a persisted row on the next render after the focus left the document elements', () => {
    const { rootNode, draw, focusRow, renderer, allSources } = createFixture();

    draw(0, 10);

    const focused = focusRow(0);

    draw(20, 10);
    (focused.firstElementChild as HTMLElement).blur();

    expect(focused.isConnected).toBe(true);
    expect(rootNode.childElementCount).toBe(11);

    draw(22, 10);

    expect(focused.isConnected).toBe(false);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(allSources()).toEqual(range(22, 10));
  });

  it('should not keep a row after the index-mapper state changed, and keep it again from the next draw', () => {
    const { draw, focusRow, renderer, state, rootNode } = createFixture();

    draw(0, 10);

    const focused = focusRow(5);

    state.renderEpoch = 1;
    draw(3, 10);

    expect(renderer.getRenderedNode(5)).toBe(focused);
    expect(focused.textContent).toBe('row 8');

    draw(6, 10);

    expect(renderer.getRenderedNode(2)).toBe(focused);
    expect(focused.textContent).toBe('row 8');
    expect(rootNode.childElementCount).toBe(10);
  });

  it.each([
    ['before', 1, 20, 0],
    ['after', 28, 5, 9],
  ])('should make a row kept %s the band a row of the band again, in its place, after the index-mapper ' +
    'state changed', (side, focusedSource, offset, bandIndex) => {
    const { draw, focusRow, renderer, state, rootNode, movedRows } = createFixture();

    draw(focusedSource - 1, 10);

    const focused = focusRow(focusedSource);

    draw(offset, 10);

    expect(renderer.getPersistedRow()?.sourceRow).toBe(focusedSource);
    movedRows.clear();
    state.renderEpoch = 1;

    expect(renderer.getFocusedSourceRow()).toBe(-1);

    draw(offset, 10);

    expect(renderer.getPersistedRow()).toBe(null);
    expect(renderer.getTreeRows()).toBe(null);
    expect(focused.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
    expect(movedRows.has(focused)).toBe(false);
    expect(document.activeElement).toBe(focused.firstElementChild);
    expect(rootNode.childElementCount).toBe(10);
    expect(renderer.getRenderedNode(bandIndex)).toBe(focused);
    expect(focused.textContent).toBe(`row ${offset + bandIndex}`);
    expect(renderer.getFocusedSourceRow()).toBe(offset + bandIndex);
  });

  it.each([
    ['before', 1, 20, 6, 0],
    ['after', 28, 5, 6, 5],
    ['before', 1, 20, 14, 0],
    ['after', 28, 5, 14, 10],
  ])('should not remove or move a row kept %s the band when the index-mapper state changed and the band ' +
    'takes another size', (side, focusedSource, offset, nextSize, bandIndex) => {
    const { draw, focusRow, renderer, state, rootNode, movedRows } = createFixture();

    draw(focusedSource - 1, 10);

    const focused = focusRow(focusedSource);

    draw(offset, 10);
    movedRows.clear();
    state.renderEpoch = 1;
    draw(offset, nextSize);

    expect(movedRows.has(focused)).toBe(false);
    expect(document.activeElement).toBe(focused.firstElementChild);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(focused.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
    expect(rootNode.childElementCount).toBe(nextSize);
    expect(renderer.getRenderedNode(bandIndex)).toBe(focused);
  });

  it('should not remove the focused row of the band when the index-mapper state changed and the band ' +
    'ends before that row', () => {
    const { draw, focusRow, renderer, state, rootNode, movedRows } = createFixture();

    draw(0, 10);

    const focused = focusRow(8);

    movedRows.clear();
    state.renderEpoch = 1;
    draw(0, 4);

    expect(movedRows.has(focused)).toBe(false);
    expect(document.activeElement).toBe(focused.firstElementChild);
    expect(rootNode.childElementCount).toBe(4);
    expect(renderer.getRenderedNode(3)).toBe(focused);
    expect(focused.textContent).toBe('row 3');
  });

  it('should remove the focused row when the index-mapper state changed and the draw renders no row', () => {
    const { draw, focusRow, state, rootNode } = createFixture();

    draw(0, 10);
    focusRow(8);
    state.renderEpoch = 1;
    draw(0, 0);

    expect(rootNode.childElementCount).toBe(0);
  });

  it('should not hand a row kept in another index-mapper state to the table that draws the same rows', () => {
    const { draw, focusRow, renderer, state, rootNode } = createFixture();
    const input = document.body.appendChild(document.createElement('input'));

    draw(0, 10);
    focusRow(1);
    draw(20, 10);
    input.focus();
    state.partnerFocusedRow = 1;
    state.renderEpoch = 1;
    draw(20, 10);

    expect(renderer.getPersistedRow()).toBe(null);
    expect(rootNode.childElementCount).toBe(10);
    input.remove();
  });

  it('should not keep a row of a table that does not keep its focused row', () => {
    const { draw, focusRow, renderer, state, rootNode } = createFixture();

    state.keepsFocusedRow = false;
    draw(0, 16);

    const focused = focusRow(0);

    draw(10, 8);

    expect(renderer.getPersistedRow()).toBe(null);
    expect(focused.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
    expect(rootNode.childElementCount).toBe(8);
  });

  it('should keep the focused row alone in the TBODY when the band is empty', () => {
    const { rootNode, draw, focusRow, renderer } = createFixture();

    draw(0, 10);

    const focused = focusRow(3);

    draw(0, 0);

    expect(rootNode.childElementCount).toBe(1);
    expect(renderer.getPersistedRow()).toEqual({ element: focused, sourceRow: 3, leading: false });

    draw(0, 10);

    expect(renderer.getPersistedRow()).toBe(null);
    expect(renderer.getRenderedNode(3)).toBe(focused);
    expect(rootNode.childElementCount).toBe(10);
  });

  it('should keep the row the other table has the focus in as a persisted row, and release it on the render ' +
     'after that table lost the focus', () => {
    const { rootNode, draw, renderer, state, movedRows, allSources, bandSources } = createFixture();

    draw(0, 10);

    const partnerRow = rootNode.children[2] as HTMLElement;

    state.partnerFocusedRow = 2;
    movedRows.clear();
    draw(20, 10);

    expect(movedRows.has(partnerRow)).toBe(false);
    expect(rootNode.firstElementChild).toBe(partnerRow);
    expect(partnerRow.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(true);
    expect(partnerRow.textContent).toBe('row 2');
    expect(renderer.getPersistedRow()).toEqual({ element: partnerRow, sourceRow: 2, leading: true });
    expect(renderer.getFocusedSourceRow()).toBe(-1);
    expect(bandSources()).toEqual(range(20, 10));

    draw(23, 10);
    draw(500, 10, false);

    expect(movedRows.has(partnerRow)).toBe(false);
    expect(allSources()).toEqual([2, ...range(500, 10)]);

    state.partnerFocusedRow = -1;

    expect(partnerRow.isConnected).toBe(true);

    draw(501, 10);

    expect(partnerRow.isConnected).toBe(false);
    expect(partnerRow.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(allSources()).toEqual(range(501, 10));
  });

  it('should make the row kept for the other table a band row again when the band reaches it', () => {
    const { rootNode, draw, renderer, state, movedRows, allSources } = createFixture();

    draw(10, 10);

    const partnerRow = rootNode.children[4] as HTMLElement;

    state.partnerFocusedRow = 14;
    draw(0, 10);

    expect(renderer.getPersistedRow()).toEqual({ element: partnerRow, sourceRow: 14, leading: false });

    movedRows.clear();
    draw(6, 10);

    expect(movedRows.has(partnerRow)).toBe(false);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(renderer.getRenderedNode(8)).toBe(partnerRow);
    expect(allSources()).toEqual(range(6, 10));
  });

  it('should keep its own focused row before the row the other table names', () => {
    const { draw, focusRow, renderer, state, allSources } = createFixture();

    draw(0, 10);

    const focused = focusRow(1);

    state.partnerFocusedRow = 7;
    draw(20, 10);

    expect(renderer.getPersistedRow()).toEqual({ element: focused, sourceRow: 1, leading: true });
    expect(allSources()).toEqual([1, ...range(20, 10)]);
  });

  it('should not keep the row the other table names when the table does not keep its focused row', () => {
    const { rootNode, draw, renderer, state } = createFixture();

    state.keepsFocusedRow = false;
    draw(0, 10);
    state.partnerFocusedRow = 2;
    draw(20, 10);

    expect(renderer.getPersistedRow()).toBe(null);
    expect(rootNode.childElementCount).toBe(10);
  });

  it('should not keep a row for the other table when its source row is in no row of the TBODY', () => {
    const { rootNode, draw, renderer, state, allSources } = createFixture();

    draw(0, 10);
    state.partnerFocusedRow = 40;
    draw(20, 10);

    expect(renderer.getPersistedRow()).toBe(null);
    expect(rootNode.childElementCount).toBe(10);
    expect(allSources()).toEqual(range(20, 10));
  });

  describe('getFocusedSourceRow', () => {
    it('should answer the source row of the row that holds the focus, in the band and persisted outside it', () => {
      const { draw, focusRow, renderer } = createFixture();

      draw(0, 10);

      expect(renderer.getFocusedSourceRow()).toBe(-1);

      focusRow(5);

      expect(renderer.getFocusedSourceRow()).toBe(5);

      draw(3, 10);

      expect(renderer.getFocusedSourceRow()).toBe(5);

      draw(40, 10);

      expect(renderer.getFocusedSourceRow()).toBe(5);
    });

    it('should count a band row from after a persisted row that stands before the band', () => {
      const { draw, focusRow, renderer } = createFixture();

      draw(0, 10);
      focusRow(0);
      draw(20, 10);
      focusRow(24);

      expect(renderer.getFocusedSourceRow()).toBe(24);
    });

    it('should answer no row when the focus is outside the TBODY', () => {
      const { draw, focusRow, renderer } = createFixture();
      const input = document.body.appendChild(document.createElement('input'));

      draw(0, 10);
      focusRow(5);
      input.focus();

      expect(renderer.getFocusedSourceRow()).toBe(-1);
    });

    it('should answer no row when the index-mapper state changed since the rows were rendered', () => {
      const { draw, focusRow, renderer, state } = createFixture();

      draw(0, 10);
      focusRow(5);
      state.renderEpoch = 1;

      expect(renderer.getFocusedSourceRow()).toBe(-1);
    });
  });

  describe('getTreeRows', () => {
    it('should answer no list while the TBODY holds exactly the band', () => {
      const { draw, focusRow, renderer } = createFixture();

      draw(0, 10);
      focusRow(5);
      draw(3, 10);

      expect(renderer.getTreeRows()).toBe(null);
    });

    it('should list the rows of the band and then the persisted row, each with its grid row', () => {
      const { rootNode, draw, focusRow, renderer } = createFixture();

      draw(0, 10);

      const focused = focusRow(1);

      draw(20, 10);

      const treeRows = renderer.getTreeRows()!;

      expect(treeRows.map(({ gridRow }) => gridRow)).toEqual([...range(20, 10), 1]);
      expect(treeRows.slice(0, 10).map(({ row }) => row)).toEqual(Array.from(rootNode.children).slice(1));
      expect(treeRows[10].row).toBe(focused);
    });
  });
});
