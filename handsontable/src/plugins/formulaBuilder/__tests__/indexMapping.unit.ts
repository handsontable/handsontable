import { getCellCoordsFromMousePosition } from '../../../helpers/dom/cellCoords';
import { HandsontableAdapter } from '../handsontableAdapter';
import type { VisualHfIndexMapping } from '../internalTypes';
import type { HotStubShape } from './helpers/stubs';
import { makeAdapterOptions, makeHotStub, makePluginStub } from './helpers/stubs';

// The pointer-to-cell resolution is a collaborator of the adapter, not the unit under test.
jest.mock('../../../helpers/dom/cellCoords', () => ({
  getCellCoordsFromMousePosition: jest.fn(),
}));

const ROW_OFFSET = 100;
const COL_OFFSET = 200;

/**
 * Builds an index mapping that offsets rows by 100 and columns by 200, with
 * every translation function wrapped in a spy.
 *
 * @returns {object} The mapping with jest.fn members.
 */
function makeOffsetMapping() {
  return {
    visualToHfRow: jest.fn((visualRow: number) => visualRow + ROW_OFFSET),
    visualToHfCol: jest.fn((visualCol: number) => visualCol + COL_OFFSET),
    hfToVisualRow: jest.fn((hfRow: number) => hfRow - ROW_OFFSET),
    hfToVisualCol: jest.fn((hfCol: number) => hfCol - COL_OFFSET),
  };
}

/**
 * Builds an adapter over a 7x9 stub grid with the offset mapping injected.
 *
 * @param {object} hotOverrides Per-test Handsontable stub overrides.
 * @param {object} mappingOverrides Per-test mapping overrides.
 * @returns {object} The adapter, overlay host, stubs, and spies.
 */
function makeMappedAdapter(
  hotOverrides: Partial<HotStubShape> = {},
  mappingOverrides: Partial<VisualHfIndexMapping> = {},
) {
  const overlayHost = document.createElement('div');

  document.body.appendChild(overlayHost);

  const mapping = { ...makeOffsetMapping(), ...mappingOverrides };
  const hot = makeHotStub({
    countRows: () => 7,
    countCols: () => 9,
    rowIndexMapper: { getRenderableFromVisualIndex: index => index, getNumberOfIndexes: () => 7 },
    columnIndexMapper: { getRenderableFromVisualIndex: index => index, getNumberOfIndexes: () => 9 },
    ...hotOverrides,
  });
  const plugin = {
    ...makePluginStub(),
    selectFormulaCell: jest.fn(),
    selectFormulaCells: jest.fn(),
  };
  const adapter = new HandsontableAdapter(makeAdapterOptions(hot, overlayHost, mapping), plugin);

  return { adapter, overlayHost, hot, mapping, plugin };
}

/**
 * Builds an adapter over a grid stub with the given hidden visual rows/columns,
 * using identity visual/HF index mapping (HF and visual assertions are equivalent
 * in these tests, since only the renderable axis is exercised).
 *
 * @param {object} options Grid size and hidden visual row/column indexes.
 * @returns {HandsontableAdapter} The adapter, wired to a stub grid with hidden indexes.
 */
function buildAdapterWithHidden({
  hiddenRows = [],
  hiddenCols = [],
  size,
}: {
  hiddenRows?: number[];
  hiddenCols?: number[];
  size: { rows: number; cols: number };
}): HandsontableAdapter {
  const overlayHost = document.createElement('div');

  document.body.appendChild(overlayHost);

  const hot = makeHotStub({
    countRows: () => size.rows,
    countCols: () => size.cols,
    rowIndexMapper: {
      getRenderableFromVisualIndex: (visualIndex: number) => (hiddenRows.includes(visualIndex) ? null : visualIndex),
      getNumberOfIndexes: () => size.rows,
    },
    columnIndexMapper: {
      getRenderableFromVisualIndex: (visualIndex: number) => (hiddenCols.includes(visualIndex) ? null : visualIndex),
      getNumberOfIndexes: () => size.cols,
    },
  });
  const plugin = makePluginStub();

  return new HandsontableAdapter(makeAdapterOptions(hot, overlayHost), plugin);
}

afterEach(() => {
  (getCellCoordsFromMousePosition as jest.Mock).mockReset();
  document.body.replaceChildren();
});

describe('HandsontableAdapter index mapping', () => {
  it('translates the cell under the pointer into HF space through the injected mapping', () => {
    const { adapter, mapping } = makeMappedAdapter();

    (getCellCoordsFromMousePosition as jest.Mock).mockReturnValue({ row: 3, col: 4 });

    expect(adapter.getCellAddressAt(10, 10)).toEqual({
      sheet: '',
      row: 3 + ROW_OFFSET,
      col: 4 + COL_OFFSET,
    });
    expect(mapping.visualToHfRow).toHaveBeenCalledWith(3);
    expect(mapping.visualToHfCol).toHaveBeenCalledWith(4);
  });

  it('steps a cell in visual space and maps the result back to HF space', () => {
    const { adapter, mapping } = makeMappedAdapter();

    expect(adapter.stepCell({ sheet: '', row: 103, col: 204 }, 'down')).toEqual({
      sheet: '',
      row: 104,
      col: 204,
    });
    expect(mapping.hfToVisualRow).toHaveBeenCalledWith(103);
    expect(mapping.hfToVisualCol).toHaveBeenCalledWith(204);
    expect(mapping.visualToHfRow).toHaveBeenCalledWith(4);
  });

  it('clamps a step at the visual grid edge', () => {
    const { adapter } = makeMappedAdapter();

    expect(adapter.stepCell({ sheet: '', row: 106, col: 204 }, 'down')).toEqual({
      sheet: '',
      row: 106,
      col: 204,
    });
  });

  it('returns the step start unchanged when the mapping cannot resolve it', () => {
    const { adapter } = makeMappedAdapter({}, { hfToVisualRow: () => -1 });
    const from = { sheet: '', row: 103, col: 204 };

    expect(adapter.stepCell(from, 'down')).toEqual(from);
  });

  it('probes cell data in visual space and returns the data edge in HF space', () => {
    const getDataAtCell = jest.fn((row: number) => (row <= 2 ? 'x' : null));
    const { adapter } = makeMappedAdapter({ getDataAtCell });

    expect(adapter.getDataEdge({ sheet: '', row: 100, col: 200 }, 'down')).toEqual({
      sheet: '',
      row: 102,
      col: 200,
    });
    expect(getDataAtCell).toHaveBeenCalledWith(1, 0);
    expect(getDataAtCell).not.toHaveBeenCalledWith(101, 200);
  });

  it('returns the data-edge start unchanged when the mapping cannot resolve it', () => {
    const { adapter } = makeMappedAdapter({}, { hfToVisualCol: () => -1 });
    const from = { sheet: '', row: 100, col: 200 };

    expect(adapter.getDataEdge(from, 'down')).toEqual(from);
  });

  it('scrolls to the visual coordinates of an HF address', () => {
    const scrollViewportTo = jest.fn(() => true);
    const { adapter } = makeMappedAdapter({
      scrollViewportTo,
      getFirstFullyVisibleRow: () => 0,
      getLastFullyVisibleRow: () => 4,
      getFirstFullyVisibleColumn: () => 0,
      getLastFullyVisibleColumn: () => 4,
    });

    adapter.scrollCellIntoView({ sheet: '', row: 106, col: 206 });

    expect(scrollViewportTo).toHaveBeenCalledWith({
      row: 6,
      verticalSnap: 'bottom',
      col: 6,
      horizontalSnap: 'end',
    });
  });

  it('does not scroll for an address the mapping cannot resolve', () => {
    const scrollViewportTo = jest.fn(() => true);
    const { adapter } = makeMappedAdapter({ scrollViewportTo }, { hfToVisualRow: () => -1 });

    adapter.scrollCellIntoView({ sheet: '', row: 106, col: 206 });

    expect(scrollViewportTo).not.toHaveBeenCalled();
  });

  it('maps HF coordinates to visual before delegating selection to the plugin', () => {
    const { adapter, plugin } = makeMappedAdapter({
      rowIndexMapper: { getRenderableFromVisualIndex: index => index, getNumberOfIndexes: () => ROW_OFFSET + 7 },
      columnIndexMapper: { getRenderableFromVisualIndex: index => index, getNumberOfIndexes: () => COL_OFFSET + 9 },
    });

    adapter.setActiveCell({ sheet: '', row: 105, col: 207 });

    expect(plugin.selectFormulaCell).toHaveBeenCalledWith(5, 7);

    adapter.setSelection({
      start: { sheet: '', row: 101, col: 202 },
      end: { sheet: '', row: 103, col: 204 },
    });

    expect(plugin.selectFormulaCells).toHaveBeenCalledWith(1, 2, 3, 4);
  });
});

describe('HandsontableAdapter host delegation', () => {
  it('reads the grid size from the host index mappers', () => {
    const { adapter } = makeMappedAdapter();

    expect(adapter.getGridSize()).toEqual({ rows: 7, cols: 9 });
  });

  it('resolves the element that scrolls the rows, and null when the window scrolls them', () => {
    const holder = document.createElement('div');
    const viewWith = (mainTableScrollableElement: unknown) => ({
      _wt: { wtOverlays: { topOverlay: { mainTableScrollableElement } } },
    });
    const { adapter } = makeMappedAdapter({ view: viewWith(holder) } as Parameters<typeof makeMappedAdapter>[0]);

    expect(adapter.getScrollHolder()).toBe(holder);

    const { adapter: windowScrolled } = makeMappedAdapter(
      { view: viewWith(window) } as Parameters<typeof makeMappedAdapter>[0],
    );

    expect(windowScrolled.getScrollHolder()).toBeNull();

    const { adapter: noView } = makeMappedAdapter();

    expect(noView.getScrollHolder()).toBeNull();
  });

  it('resolves the holder that scrolls the columns when the window scrolls the rows', () => {
    const holder = document.createElement('div');
    const view = {
      _wt: {
        wtOverlays: {
          topOverlay: { mainTableScrollableElement: window },
          inlineStartOverlay: { mainTableScrollableElement: holder },
        },
      },
    };
    const { adapter } = makeMappedAdapter({ view } as Parameters<typeof makeMappedAdapter>[0]);

    expect(adapter.getScrollHolder()).toBe(holder);
  });

  it('auto-scrolls the scroll holder when it owns both axes, and tells the view of each vertical step', () => {
    const holder = document.createElement('div');
    const scrollTopAtNote: number[] = [];
    const view = {
      noteOwnVerticalScroll: jest.fn(() => scrollTopAtNote.push(holder.scrollTop)),
      _wt: {
        wtOverlays: {
          topOverlay: { mainTableScrollableElement: holder },
          inlineStartOverlay: { mainTableScrollableElement: holder },
        },
      },
    };
    const { adapter } = makeMappedAdapter({ view } as Parameters<typeof makeMappedAdapter>[0]);

    jest.spyOn(holder, 'getBoundingClientRect').mockReturnValue({
      left: 20, top: 40, right: 320, bottom: 240,
    } as DOMRect);
    jest.spyOn(holder, 'clientWidth', 'get').mockReturnValue(300);
    jest.spyOn(holder, 'clientHeight', 'get').mockReturnValue(200);

    const target = adapter.getAutoScrollTarget() as NonNullable<ReturnType<typeof adapter.getAutoScrollTarget>>;

    expect(target).not.toBe(holder);
    expect(target.getBoundingClientRect()).toEqual({ left: 20, top: 40, right: 320, bottom: 240 });
    expect([target.clientLeft, target.clientTop, target.clientWidth, target.clientHeight]).toEqual([0, 0, 300, 200]);

    target.scrollLeft = 12;

    expect(holder.scrollLeft).toBe(12);
    expect(target.scrollLeft).toBe(12);
    expect(view.noteOwnVerticalScroll).not.toHaveBeenCalled();

    target.scrollTop = 24;
    target.scrollTop = 48;

    expect(holder.scrollTop).toBe(48);
    expect(target.scrollTop).toBe(48);
    expect(scrollTopAtNote).toEqual([24, 48]);

    jest.restoreAllMocks();
  });

  it('auto-scrolls the window\'s viewport vertically and the holder horizontally when they split the axes', () => {
    const holder = document.createElement('div');
    const view = {
      noteOwnVerticalScroll: jest.fn(),
      _wt: {
        wtOverlays: {
          topOverlay: { mainTableScrollableElement: window },
          inlineStartOverlay: { mainTableScrollableElement: holder },
        },
      },
    };
    const { adapter } = makeMappedAdapter({ view } as Parameters<typeof makeMappedAdapter>[0]);
    const viewport = document.documentElement;
    const scroller = document.scrollingElement ?? viewport;

    jest.spyOn(viewport, 'clientHeight', 'get').mockReturnValue(600);
    jest.spyOn(viewport, 'clientWidth', 'get').mockReturnValue(800);
    // The holder is as tall as the table: a pointer below the window would still sit inside it.
    jest.spyOn(holder, 'getBoundingClientRect').mockReturnValue({
      left: 20, top: 40, right: 320, bottom: 2400,
    } as DOMRect);
    jest.spyOn(holder, 'clientWidth', 'get').mockReturnValue(300);
    jest.spyOn(holder, 'clientHeight', 'get').mockReturnValue(2360);

    const target = adapter.getAutoScrollTarget();

    expect(target?.getBoundingClientRect()).toEqual({ left: 20, top: 0, right: 320, bottom: 600 });
    expect([target?.clientWidth, target?.clientHeight]).toEqual([300, 600]);

    scroller.scrollTop = 0;
    holder.scrollLeft = 0;
    (target as NonNullable<typeof target>).scrollLeft = 12;

    expect(view.noteOwnVerticalScroll).not.toHaveBeenCalled();

    (target as NonNullable<typeof target>).scrollTop = 24;

    expect(scroller.scrollTop).toBe(24);
    expect(holder.scrollLeft).toBe(12);
    expect(scroller.scrollLeft).toBe(0);
    expect(view.noteOwnVerticalScroll).toHaveBeenCalled();

    scroller.scrollTop = 0;
    jest.restoreAllMocks();
  });

  it('auto-scrolls the window\'s viewport when the window scrolls both axes', () => {
    const view = {
      noteOwnVerticalScroll: jest.fn(),
      _wt: {
        wtOverlays: {
          topOverlay: { mainTableScrollableElement: window },
          inlineStartOverlay: { mainTableScrollableElement: window },
        },
      },
    };
    const { adapter } = makeMappedAdapter({ view } as Parameters<typeof makeMappedAdapter>[0]);
    const viewport = document.documentElement;
    const scroller = document.scrollingElement ?? viewport;

    jest.spyOn(viewport, 'clientWidth', 'get').mockReturnValue(800);
    jest.spyOn(viewport, 'clientHeight', 'get').mockReturnValue(600);
    // The document's own rectangle spans the whole page, which is what the stand-in must not report.
    jest.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: -300, right: 800, bottom: 1700,
    } as DOMRect);

    const target = adapter.getAutoScrollTarget();

    expect(target).not.toBeNull();
    expect(target).not.toBe(viewport);
    expect(target?.getBoundingClientRect()).toEqual({ left: 0, top: 0, right: 800, bottom: 600 });
    expect([target?.clientLeft, target?.clientTop, target?.clientWidth, target?.clientHeight])
      .toEqual([0, 0, 800, 600]);

    scroller.scrollTop = 0;
    scroller.scrollLeft = 0;
    (target as NonNullable<typeof target>).scrollLeft = 12;

    expect(view.noteOwnVerticalScroll).not.toHaveBeenCalled();

    (target as NonNullable<typeof target>).scrollTop = 24;

    expect(view.noteOwnVerticalScroll).toHaveBeenCalledTimes(1);
    expect(scroller.scrollTop).toBe(24);
    expect(scroller.scrollLeft).toBe(12);
    expect(target?.scrollTop).toBe(24);
    expect(target?.scrollLeft).toBe(12);

    scroller.scrollTop = 0;
    scroller.scrollLeft = 0;
    jest.restoreAllMocks();
  });
});

describe('stepCell over hidden columns', () => {
  it('skips a hidden column when stepping right', () => {
    // grid 6 cols, visual col 2 hidden (renderable mapping returns null for it)
    const adapter = buildAdapterWithHidden({ hiddenCols: [2], size: { rows: 10, cols: 6 } });

    const stepped = adapter.stepCell({ sheet: '', row: 7, col: 1 }, 'right');

    expect(stepped.col).toBe(3); // lands past hidden col 2
  });

  it('skips a hidden column when stepping left', () => {
    const adapter = buildAdapterWithHidden({ hiddenCols: [2], size: { rows: 10, cols: 6 } });

    const stepped = adapter.stepCell({ sheet: '', row: 7, col: 3 }, 'left');

    expect(stepped.col).toBe(1);
  });

  it('stays put when everything toward the edge is hidden', () => {
    const adapter = buildAdapterWithHidden({ hiddenCols: [4, 5], size: { rows: 10, cols: 6 } });

    const stepped = adapter.stepCell({ sheet: '', row: 7, col: 3 }, 'right');

    expect(stepped.col).toBe(3); // unchanged
  });
});
