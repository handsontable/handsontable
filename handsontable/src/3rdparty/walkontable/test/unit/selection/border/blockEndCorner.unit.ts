import Border from 'walkontable/selection/border/border';
import { CUSTOM_SELECTION_TYPE } from 'walkontable/selection/constants';

/**
 * `Border#getBlockEndCorner`, run against a stub `this`: the method reads the `onModifyGetCellCoords` setting
 * and the border's selection type only, so no DOM is built.
 */

type BorderStub = {
  wot: { getSetting: (key: string, ...args: unknown[]) => unknown },
  settings: { selectionType?: string },
};

/**
 * Builds the stub.
 *
 * @param {Function} hookAnswer What the `onModifyGetCellCoords` setting returns for a coordinate.
 * @param {string} [selectionType] The border's selection type.
 * @returns {object}
 */
function createBorder(hookAnswer: (row: number, column: number, source: unknown) => unknown,
                      selectionType?: string): BorderStub {
  const wot = {
    getSetting: (key: string, ...args: unknown[]) => {
      if (key !== 'onModifyGetCellCoords') {
        throw new Error(`unexpected setting ${key}`);
      }

      return hookAnswer(args[0] as number, args[1] as number, args[3]);
    },
  };

  return Object.assign(Object.create(Border.prototype), { wot, settings: { selectionType } }) as BorderStub;
}

type CornerFn = (isSingleCell: boolean, toRow: number, toColumn: number) => [number, number];

// The border's unclamped box, as `measure()` gets it: the extension applies to a box of one coordinate only.
const rangeCorner = (border: BorderStub, from: [number, number], to: [number, number]): [number, number] =>
  (Border.prototype as unknown as { getBlockEndCorner: CornerFn })
    .getBlockEndCorner.call(border, from[0] === to[0] && from[1] === to[1], to[0], to[1]);

// A selected merged cell reaches the border as one coordinate, its first cell.
const corner = (border: BorderStub, row: number, column: number): [number, number] =>
  rangeCorner(border, [row, column], [row, column]);

describe('Border#getBlockEndCorner', () => {
  it('should extend the corner to the last row and column of the merged block it lies in', () => {
    const border = createBorder(() => [3, 1, 5, 2]);

    expect(corner(border, 3, 1)).toEqual([5, 2]);
  });

  it('should ask the `meta` source, which is never clamped to the overlay being drawn', () => {
    const sources: unknown[] = [];
    const border = createBorder((row, column, source) => {
      sources.push(source);

      return [row, column, row, column];
    });

    corner(border, 2, 2);

    expect(sources).toEqual(['meta']);
  });

  it('should keep a corner past the block, as a range whose end lies beyond it', () => {
    const border = createBorder(() => [3, 1, 5, 2]);

    expect(rangeCorner(border, [3, 1], [7, 4])).toEqual([7, 4]);
  });

  it('should keep the corner of a header selection that cuts a merged block', () => {
    // `selectRows(12)` is never grown over a merge, so its bottom-end cell can be a block's first cell while
    // the selection ends on row 12.
    const border = createBorder(() => [12, 9, 13, 9]);

    expect(rangeCorner(border, [12, -1], [12, 9])).toEqual([12, 9]);
    expect(rangeCorner(border, [12, 0], [12, 9])).toEqual([12, 9]);
  });

  it('should keep the corner of a header selection that starts on the block\'s first cell', () => {
    // A row selection with no row headers starts on column 0, the first cell of a block that spans the row.
    const border = createBorder(() => [12, 0, 13, 9]);

    expect(rangeCorner(border, [12, 0], [12, 9])).toEqual([12, 9]);
  });

  it('should not ask for the block of a range of several cells', () => {
    let asked = 0;
    const border = createBorder(() => {
      asked += 1;

      return [3, 1, 5, 2];
    });

    rangeCorner(border, [3, 1], [5, 2]);

    expect(asked).toBe(0);
  });

  it('should keep the corner of a range that ends inside a block it does not start on', () => {
    const border = createBorder(() => [13, 0, 13, 2], CUSTOM_SELECTION_TYPE);

    expect(rangeCorner(border, [10, 0], [13, 0])).toEqual([13, 0]);
  });

  it('should keep the corner when the hook gives no full extent', () => {
    expect(corner(createBorder(() => undefined), 3, 1)).toEqual([3, 1]);
    expect(corner(createBorder(() => [3, 1, null, null]), 3, 1)).toEqual([3, 1]);
    expect(corner(createBorder(() => [3, 1, 5]), 3, 1)).toEqual([3, 1]);
  });

  it('should keep the row of a custom border and extend its column only', () => {
    const border = createBorder(() => [3, 1, 5, 2], CUSTOM_SELECTION_TYPE);

    expect(corner(border, 3, 1)).toEqual([3, 2]);
  });
});

/**
 * Builds a stub for `Border#getRenderedBlockEndCorner`: a table that renders up to the given row and column,
 * drawn as the given overlay, and a master whose last visible row and column come from the draw's snapshot.
 *
 * @param {object} options The block, the table and the snapshot.
 * @returns {object}
 */
function createHandleBorder({ block, overlay = 'master', lastRendered = [99, 99], lastVisible = [99, 99] }: {
  block: [number, number, number, number],
  overlay?: string,
  lastRendered?: [number, number],
  lastVisible?: [number, number],
}): object {
  const range = (end: number) => ({ partial: [0, end], full: [0, end] });
  const wot = {
    getSetting: (key: string) => (key === 'onModifyGetCellCoords' ? block : undefined),
    wtTable: {
      name: overlay,
      getLastRenderedRow: () => lastRendered[0],
      getLastRenderedColumn: () => lastRendered[1],
    },
    wtOverlays: { selectionVisibleRange: { row: range(lastVisible[0]), column: range(lastVisible[1]) } },
  };

  return Object.assign(Object.create(Border.prototype), { wot, settings: {} });
}

const handleCorner = (border: object, row: number, column: number): [number, number] =>
  (Border.prototype as unknown as { getRenderedBlockEndCorner: CornerFn })
    .getRenderedBlockEndCorner.call(border, true, row, column);

describe('Border#getRenderedBlockEndCorner', () => {
  it('should read the block\'s corner when the overlay shows it', () => {
    expect(handleCorner(createHandleBorder({ block: [10, 1, 12, 3] }), 10, 1)).toEqual([12, 3]);
  });

  it('should stop at the last rendered track for a block whose end is not rendered', () => {
    const border = createHandleBorder({ block: [5, 3, 299, 40], lastRendered: [120, 20], lastVisible: [130, 30] });

    expect(handleCorner(border, 5, 3)).toEqual([120, 20]);
  });

  it('should stop at the master\'s last visible track on an axis the overlay scrolls', () => {
    // Without `virtualized`, MergeCells renders the whole block, so the rendered band reaches its end.
    const border = createHandleBorder({ block: [5, 3, 299, 40], lastRendered: [299, 40], lastVisible: [110, 12] });

    expect(handleCorner(border, 5, 3)).toEqual([110, 12]);
  });

  it('should not cap a frozen axis by the master\'s visible range', () => {
    // The bottom clone shows its frozen rows, which lie past the master's last visible row.
    const border = createHandleBorder({ block: [13, 1, 14, 3], overlay: 'bottom', lastVisible: [12, 99] });

    expect(handleCorner(border, 13, 1)).toEqual([14, 3]);
  });

  it('should keep a corner that is no merged block, even when it is scrolled out', () => {
    const border = createHandleBorder({ block: [150, 3, 150, 3], lastRendered: [120, 20], lastVisible: [110, 12] });

    expect(handleCorner(border, 150, 3)).toEqual([150, 3]);
  });
});
