import type { HotInstance } from '../../../core/types';
import * as C from '../../../i18n/constants';
import type { StructureAxis } from '../structure';

/**
 * What a "Restore row" or "Restore column" entry needs from the plugin.
 */
export interface RestoreItemSource {
  /**
   * Returns the physical indexes of the axis marked for removal, ascending.
   */
  getMarked(axis: StructureAxis): readonly number[];
  /**
   * Takes the removal mark off physical indexes of the axis, in one operation.
   */
  restore(axis: StructureAxis, physicalIndexes: number[]): boolean;
}

/**
 * The key and the phrase of each axis's entry.
 */
const ITEMS: Readonly<Record<StructureAxis, { key: string, phrase: string }>> = {
  row: { key: 'pending_changes_restore_row', phrase: C.PENDING_CHANGES_CONTEXTMENU_RESTORE_ROW },
  column: { key: 'pending_changes_restore_column', phrase: C.PENDING_CHANGES_CONTEXTMENU_RESTORE_COLUMN },
};

/**
 * Lists the marked physical indexes of an axis that the selection touches and the user can see. It walks the
 * marks, not the selection, so a whole-column selection costs the number of marks, not the number of rows (the
 * plugin lists the marks in one pass over the axis, kept until the flags change). A
 * mark `removed: 'hide'` hid (or another plugin hides) is left out: the user cannot see it, so the menu does not
 * offer it, and the API restores it.
 *
 * @param {Core} hot The Handsontable instance.
 * @param {string} axis `'row'` or `'column'`.
 * @param {number[]} marked The physical indexes marked for removal.
 * @returns {number[]}
 */
export function getSelectedMarked(hot: HotInstance, axis: StructureAxis, marked: readonly number[]): number[] {
  const ranges = marked.length === 0 ? undefined : hot.getSelectedRange();

  if (ranges === undefined || ranges.length === 0) {
    return [];
  }

  const isRow = axis === 'row';
  const mapper = isRow ? hot.rowIndexMapper : hot.columnIndexMapper;

  return marked.filter((physicalIndex) => {
    const visualIndex = mapper.getVisualFromPhysicalIndex(physicalIndex);

    if (visualIndex === null || mapper.isHidden(physicalIndex)) {
      return false;
    }

    return ranges.some((range) => {
      const from = range.getTopStartCorner();
      const to = range.getBottomEndCorner();
      const first = isRow ? from.row : from.col;
      const last = isRow ? to.row : to.col;

      return first !== null && last !== null && visualIndex >= first && visualIndex <= last;
    });
  });
}

/**
 * Builds the context menu entry that takes the removal mark off the rows (or columns) of the selection, in one
 * undoable operation. It is hidden unless the selection touches a marked row (or column).
 *
 * @param {string} axis `'row'` or `'column'`.
 * @param {object} source What the entry needs from the plugin.
 * @returns {object}
 */
export function restoreItem(axis: StructureAxis, source: RestoreItemSource) {
  const { key, phrase } = ITEMS[axis];

  return {
    key,
    name(this: HotInstance): string {
      const count = getSelectedMarked(this, axis, source.getMarked(axis)).length;

      return this.getTranslatedPhrase(phrase, count > 1 ? 1 : 0) as string;
    },
    callback(this: HotInstance) {
      source.restore(axis, getSelectedMarked(this, axis, source.getMarked(axis)));
    },
    // As `hidden()`: `executeCommand()` asks `disabled` only, and a command is never taken out of the menu's
    // executor, so the entry of a plugin that is off must answer here too (`utils/menu/AGENTS.md`).
    disabled(this: HotInstance): boolean {
      return getSelectedMarked(this, axis, source.getMarked(axis)).length === 0;
    },
    hidden(this: HotInstance): boolean {
      return getSelectedMarked(this, axis, source.getMarked(axis)).length === 0;
    },
  };
}
