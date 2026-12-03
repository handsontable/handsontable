import { RowsRenderer } from 'walkontable/render/rows';
import { HUSK_BOX_SIZES } from 'walkontable/render/huskBoxes';
import { BAND_FIRST_ROW_CLASSNAME, BAND_LAST_ROW_CLASSNAME } from 'walkontable/render/heldRows';
import type { TableRenderer } from 'walkontable/render/tableRenderer';

interface Fixture {
  renderer: RowsRenderer;
  rootNode: HTMLElement;
  state: { offset: number; size: number; holdsRows: boolean };
  /**
   * Renders the band and records on every band row the source row it shows.
   */
  draw(offset: number, size: number): void;
  /**
   * The source rows of the rows that carry the class, in DOM order.
   */
  marked(className: string): number[];
}

/**
 * Builds a rows renderer of a master table that keeps its focused row, over a TBODY that is attached
 * to the document.
 *
 * @returns {Fixture}
 */
function createFixture(): Fixture {
  const table = document.createElement('table');
  const rootNode = document.createElement('tbody');

  table.appendChild(rootNode);
  document.body.appendChild(table);

  const renderer = new RowsRenderer(rootNode);
  const state = { offset: 0, size: 0, holdsRows: false };

  renderer.setTable({
    rootDocument: document,
    activeOverlayName: 'master',
    rowHeadersCount: 0,
    columnsToRender: 2,
    keepsFilledRows: false,
    keptRowsFrom: 0,
    keptRowsTo: 0,
    renderEpoch: 0,
    heldRowsMirror: null,
    keepsFocusedRow: true,
    partnerFocusedRow: -1,
    get rowsToRender() {
      return state.size;
    },
    get holdsRows() {
      return state.holdsRows;
    },
    rowOffset: (row: number) => row * 23,
    renderedRowToSource: (renderedRow: number) => state.offset + renderedRow,
    huskBoxSizes: HUSK_BOX_SIZES,
    isAriaEnabled: () => false,
    isRowRecyclingAllowed: () => true,
  } as unknown as TableRenderer);

  return {
    renderer,
    rootNode,
    state,
    draw(offset: number, size: number) {
      state.offset = offset;
      state.size = size;
      renderer.render();

      for (let index = 0; index < size; index++) {
        const tr = renderer.getRenderedNode(index) as HTMLElement;

        tr.dataset.source = `${offset + index}`;

        if (tr.firstElementChild === null) {
          const td = document.createElement('td');

          td.tabIndex = -1;
          tr.appendChild(td);
        }
      }
    },
    marked: className => Array.from(rootNode.querySelectorAll(`tr.${className}`))
      .map(tr => Number((tr as HTMLElement).dataset.source)),
  };
}

describe('the first-row and last-row classes of a TBODY', () => {
  const anyMark = `.${BAND_FIRST_ROW_CLASSNAME}, .${BAND_LAST_ROW_CLASSNAME}`;
  let fixture: Fixture;

  beforeEach(() => {
    fixture = createFixture();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should mark no row while the TBODY holds only the band', () => {
    [[0, 10], [3, 10], [20, 6], [18, 12], [4, 1], [0, 0], [0, 10]].forEach(([offset, size]) => {
      fixture.draw(offset, size);

      expect(fixture.rootNode.childElementCount).toBe(size);
      expect(fixture.rootNode.querySelector(anyMark)).toBe(null);
    });
  });

  it('should mark the first row of the band once rows of a hold stand before it', () => {
    fixture.draw(0, 10);
    fixture.state.holdsRows = true;
    fixture.draw(0, 10);

    expect(fixture.rootNode.querySelector(anyMark)).toBe(null);

    fixture.draw(6, 10);

    expect(fixture.rootNode.childElementCount).toBe(11);
    expect(fixture.rootNode.querySelectorAll('tr:not(.htHuskRun)').length).toBe(16);
    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([6]);
    expect(fixture.marked(BAND_LAST_ROW_CLASSNAME)).toEqual([]);
  });

  it('should mark only the first row when the band moves back, because the rows after it are removed', () => {
    fixture.draw(0, 10);
    fixture.state.holdsRows = true;
    fixture.draw(0, 10);
    fixture.draw(6, 10);
    fixture.draw(12, 10);
    fixture.draw(8, 10);

    expect(fixture.rootNode.childElementCount).toBe(11);
    expect(fixture.rootNode.lastElementChild).toBe(fixture.renderer.getRenderedNode(9));
    expect(fixture.rootNode.querySelectorAll('tr:not(.htHuskRun)').length).toBe(18);
    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([8]);
    expect(fixture.marked(BAND_LAST_ROW_CLASSNAME)).toEqual([]);
  });

  it('should mark the two ends of the band when the focused row is kept after it during a hold', () => {
    fixture.draw(0, 10);
    fixture.state.holdsRows = true;
    fixture.draw(0, 10);
    fixture.draw(6, 10);
    fixture.draw(12, 10);

    const focused = fixture.renderer.getRenderedNode(8) as HTMLElement;

    (focused.firstElementChild as HTMLElement).focus();
    fixture.draw(8, 10);

    expect(fixture.rootNode.lastElementChild).toBe(focused);
    expect(fixture.renderer.getPersistedRow()).toEqual({ element: focused, sourceRow: 20, leading: false });
    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([8]);
    expect(fixture.marked(BAND_LAST_ROW_CLASSNAME)).toEqual([17]);
  });

  it('should mark the two ends of the band around a row kept for the focus outside a hold', () => {
    fixture.draw(10, 10);

    const focused = fixture.renderer.getRenderedNode(8) as HTMLElement;

    (focused.firstElementChild as HTMLElement).focus();
    fixture.draw(0, 10);

    expect(fixture.rootNode.lastElementChild).toBe(focused);
    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([]);
    expect(fixture.marked(BAND_LAST_ROW_CLASSNAME)).toEqual([9]);

    fixture.draw(30, 10);

    expect(fixture.rootNode.firstElementChild).toBe(focused);
    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([30]);
    expect(fixture.marked(BAND_LAST_ROW_CLASSNAME)).toEqual([]);
  });

  it('should leave no mark when the band comes back to the start of the TBODY and the rows after it are removed', () => {
    fixture.draw(0, 10);
    fixture.state.holdsRows = true;
    fixture.draw(0, 10);
    fixture.draw(6, 10);
    fixture.draw(0, 10);

    expect(fixture.rootNode.childElementCount).toBe(10);
    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([]);
    expect(fixture.marked(BAND_LAST_ROW_CLASSNAME)).toEqual([]);
  });

  it('should put a class back on the next draw after a host replaced the class of the row', () => {
    fixture.draw(0, 10);
    fixture.state.holdsRows = true;
    fixture.draw(0, 10);
    fixture.draw(6, 10);
    (fixture.rootNode.querySelector(`.${BAND_FIRST_ROW_CLASSNAME}`) as HTMLElement).className = 'custom';
    fixture.draw(6, 10);

    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([6]);
  });

  it('should take the marks off when a row hold ends', () => {
    fixture.draw(0, 10);
    fixture.state.holdsRows = true;
    fixture.draw(0, 10);
    fixture.draw(6, 10);
    fixture.draw(12, 10);
    fixture.draw(8, 10);
    fixture.state.holdsRows = false;
    fixture.draw(8, 10);

    expect(fixture.rootNode.childElementCount).toBe(10);
    expect(fixture.rootNode.querySelector(anyMark)).toBe(null);
  });
});
