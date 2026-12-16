import Border from 'walkontable/selection/border/border';
import { CUSTOM_SELECTION_TYPE } from 'walkontable/selection/constants';

type AxisPredicate = (axis: 'row' | 'column', index: number) => boolean;

/**
 * Builds a border without running the constructor, which creates DOM. The predicates read only
 * the frozen-pane settings and the selection type.
 *
 * @param {object} options The grid shape.
 * @param {number} [options.fixedRowsTop=0] Frozen top rows.
 * @param {number} [options.fixedColumnsStart=0] Frozen start columns.
 * @param {string} [options.selectionType='area'] The type of the selection the border draws.
 * @returns {Border}
 */
function createBorder({ fixedRowsTop = 0, fixedColumnsStart = 0, selectionType = 'area' } = {}) {
  const gridSettings: Record<string, number> = { fixedRowsTop, fixedColumnsStart };

  return Object.assign(Object.create(Border.prototype), {
    wot: { getSetting: (key: string) => gridSettings[key] },
    settings: { selectionType },
  }) as { isCustomBorderOnFreezeLine: AxisPredicate, isFrozenBoundaryEdge: AxisPredicate };
}

describe('Border start freeze-line predicates', () => {
  describe('isCustomBorderOnFreezeLine', () => {
    it('should be true only for a custom border on the first column after the frozen ones', () => {
      const border = createBorder({ fixedColumnsStart: 2, selectionType: CUSTOM_SELECTION_TYPE });

      expect([1, 2, 3].map(index => border.isCustomBorderOnFreezeLine('column', index)))
        .toEqual([false, true, false]);
    });

    it('should be true only for a custom border on the first row after the frozen ones', () => {
      const border = createBorder({ fixedRowsTop: 2, selectionType: CUSTOM_SELECTION_TYPE });

      expect([1, 2, 3].map(index => border.isCustomBorderOnFreezeLine('row', index)))
        .toEqual([false, true, false]);
    });

    it('should test each axis against its own frozen panes', () => {
      const border = createBorder({
        fixedRowsTop: 1, fixedColumnsStart: 3, selectionType: CUSTOM_SELECTION_TYPE,
      });

      expect([1, 3].map(index => border.isCustomBorderOnFreezeLine('row', index))).toEqual([true, false]);
      expect([1, 3].map(index => border.isCustomBorderOnFreezeLine('column', index))).toEqual([false, true]);
    });

    it('should be false for a selection, which the frozen overlay redraws on the freeze line', () => {
      const border = createBorder({ fixedRowsTop: 2, fixedColumnsStart: 2 });

      expect(border.isFrozenBoundaryEdge('row', 2)).toBe(true);
      expect(border.isFrozenBoundaryEdge('column', 2)).toBe(true);
      expect(border.isCustomBorderOnFreezeLine('row', 2)).toBe(false);
      expect(border.isCustomBorderOnFreezeLine('column', 2)).toBe(false);
    });

    it('should be false when nothing is frozen on the axis', () => {
      const border = createBorder({ selectionType: CUSTOM_SELECTION_TYPE });

      expect(border.isCustomBorderOnFreezeLine('row', 0)).toBe(false);
      expect(border.isCustomBorderOnFreezeLine('column', 0)).toBe(false);
    });
  });
});
