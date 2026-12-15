import { RowsRenderer } from 'walkontable/render/rows';
import { BAND_FIRST_ROW_CLASSNAME, BAND_LAST_ROW_CLASSNAME } from 'walkontable/render/persistedRow';
import type { TableRenderer } from 'walkontable/render/tableRenderer';

interface Fixture {
  renderer: RowsRenderer;
  rootNode: HTMLElement;
  state: { offset: number; size: number };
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
  const state = { offset: 0, size: 0 };

  renderer.setTable({
    rootDocument: document,
    activeOverlayName: 'master',
    rowHeadersCount: 0,
    columnsToRender: 2,
    renderEpoch: 0,
    keepsFocusedRow: true,
    partnerFocusedRow: -1,
    get rowsToRender() {
      return state.size;
    },
    renderedRowToSource: (renderedRow: number) => state.offset + renderedRow,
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

  it('should mark the two ends of the band around a row kept for the focus outside it', () => {
    fixture.draw(10, 10);

    const focused = fixture.renderer.getRenderedNode(8) as HTMLElement;

    (focused.firstElementChild as HTMLElement).focus();
    fixture.draw(0, 10);

    expect(fixture.rootNode.lastElementChild).toBe(focused);
    expect(fixture.renderer.getPersistedRow()).toEqual({ element: focused, sourceRow: 18, leading: false });
    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([]);
    expect(fixture.marked(BAND_LAST_ROW_CLASSNAME)).toEqual([9]);

    fixture.draw(30, 10);

    expect(fixture.rootNode.firstElementChild).toBe(focused);
    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([30]);
    expect(fixture.marked(BAND_LAST_ROW_CLASSNAME)).toEqual([]);
  });

  it('should put a class back on the next draw after a host replaced the class of the row', () => {
    fixture.draw(10, 10);
    ((fixture.renderer.getRenderedNode(8) as HTMLElement).firstElementChild as HTMLElement).focus();
    fixture.draw(30, 10);
    (fixture.rootNode.querySelector(`.${BAND_FIRST_ROW_CLASSNAME}`) as HTMLElement).className = 'custom';
    fixture.draw(30, 10);

    expect(fixture.marked(BAND_FIRST_ROW_CLASSNAME)).toEqual([30]);
  });

  it('should take the marks off when the band reaches the kept row again', () => {
    fixture.draw(10, 10);
    ((fixture.renderer.getRenderedNode(8) as HTMLElement).firstElementChild as HTMLElement).focus();
    fixture.draw(30, 10);
    fixture.draw(12, 10);

    expect(fixture.renderer.getPersistedRow()).toBe(null);
    expect(fixture.rootNode.childElementCount).toBe(10);
    expect(fixture.rootNode.querySelector(anyMark)).toBe(null);
  });

  it('should take the marks off on the render after the focus left the kept row', () => {
    fixture.draw(10, 10);

    const cell = (fixture.renderer.getRenderedNode(8) as HTMLElement).firstElementChild as HTMLElement;

    cell.focus();
    fixture.draw(30, 10);
    cell.blur();
    fixture.draw(30, 10);

    expect(fixture.rootNode.childElementCount).toBe(10);
    expect(fixture.rootNode.querySelector(anyMark)).toBe(null);
  });
});
