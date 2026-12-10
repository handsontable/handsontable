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

const corner = (border: BorderStub, row: number, column: number): [number, number] =>
  (Border.prototype as unknown as { getBlockEndCorner: (r: number, c: number) => [number, number] })
    .getBlockEndCorner.call(border, row, column);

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

    expect(corner(border, 7, 4)).toEqual([7, 4]);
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
