import { RowsRenderer } from 'walkontable/render/rows';
import { HUSK_BOX_SIZES } from 'walkontable/render/huskBoxes';
import { PERSISTED_ROW_CLASSNAME } from 'walkontable/render/persistedRow';
import type { TableRenderer } from 'walkontable/render/tableRenderer';

interface Fixture {
  renderer: RowsRenderer;
  rootNode: HTMLElement;
  state: { offset: number; size: number; recyclable: boolean; renderEpoch: number; overlay: string };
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
 * Builds a rows renderer of a master table over a TBODY that is attached to the document.
 *
 * @returns {Fixture}
 */
function createFixture(): Fixture {
  const table = document.createElement('table');
  const rootNode = document.createElement('tbody');

  table.appendChild(rootNode);
  document.body.appendChild(table);

  const renderer = new RowsRenderer(rootNode);
  const state = { offset: 0, size: 0, recyclable: true, renderEpoch: 0, overlay: 'master' };
  const movedRows = new Set<Node>();

  renderer.setTable({
    rootDocument: document,
    get activeOverlayName() {
      return state.overlay;
    },
    get rowsToRender() {
      return state.size;
    },
    renderedRowToSource: (renderedRow: number) => state.offset + renderedRow,
    huskBoxSizes: HUSK_BOX_SIZES,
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

  it('should remove a persisted row as soon as the focus moves to another element', () => {
    const { rootNode, draw, focusRow, renderer, allSources } = createFixture();

    draw(0, 10);

    const focused = focusRow(0);

    draw(20, 10);
    expect(rootNode.childElementCount).toBe(11);

    focusRow(24);

    expect(focused.isConnected).toBe(false);
    expect(focused.classList.contains(PERSISTED_ROW_CLASSNAME)).toBe(false);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(allSources()).toEqual(range(20, 10));

    draw(21, 10);

    expect(allSources()).toEqual(range(21, 10));
    expect(renderer.getRenderedNode(3)).toBe(document.activeElement?.parentElement);
  });

  it('should remove a persisted row when the focus leaves the document elements', () => {
    const { rootNode, draw, focusRow, renderer } = createFixture();

    draw(0, 10);

    const focused = focusRow(0);

    draw(20, 10);
    (focused.firstElementChild as HTMLElement).blur();

    expect(focused.isConnected).toBe(false);
    expect(renderer.getPersistedRow()).toBe(null);
    expect(rootNode.childElementCount).toBe(10);
  });

  it('should keep a persisted row when a focusout arrives while its cell is still the active element', () => {
    const { rootNode, draw, focusRow, renderer } = createFixture();

    draw(0, 10);

    const focused = focusRow(0);

    draw(20, 10);
    (focused.firstElementChild as HTMLElement).dispatchEvent(new FocusEvent('focusout', { bubbles: true }));

    expect(focused.isConnected).toBe(true);
    expect(renderer.getPersistedRow()?.element).toBe(focused);
    expect(rootNode.childElementCount).toBe(11);
  });

  it('should remove a persisted row on the next render when the focus left it without an event', () => {
    const { rootNode, draw, focusRow, renderer, allSources } = createFixture();

    draw(0, 10);

    const focused = focusRow(0);

    draw(20, 10);

    const cell = focused.firstElementChild as HTMLElement;

    cell.addEventListener('focusout', event => event.stopImmediatePropagation());
    cell.blur();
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

  it('should not keep a row of a table that is not the master', () => {
    const { draw, focusRow, renderer, state, rootNode } = createFixture();

    state.overlay = 'inline_start';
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
});
