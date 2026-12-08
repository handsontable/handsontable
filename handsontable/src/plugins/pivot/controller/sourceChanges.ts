import type { HotInstance } from '../../../core/types';
import { warn } from '../../../helpers/console';

/**
 * One changed cell of a source row.
 */
export interface SourceEdit {
  physicalRow: number;
  prop: string;
  value: unknown;
}

/**
 * A drill-through draft as changes to the raw grid's source data.
 */
export interface SourceChanges {
  /**
   * Changed cells, addressed by physical row.
   */
  edits: SourceEdit[];
  /**
   * Physical rows to remove. Each must be a surviving (not filtered out) row.
   */
  removed: number[];
  /**
   * New rows, appended at the end of the source data. Fields not given stay `null`.
   */
  added: Record<string, unknown>[];
}

/**
 * Tells whether a change set changes nothing.
 */
export function isEmptyChanges(changes: SourceChanges): boolean {
  return changes.edits.length === 0 && changes.removed.length === 0 && changes.added.length === 0;
}

/**
 * Applies `changes` to the raw grid in one `batch`, through public API only: edits with
 * `setSourceDataAtCell` by physical row, then removals with `alter('remove_row')` on their visual
 * indexes (highest first; a row without one is skipped with a warning), then additions appended at the
 * end of the source data with `alter('insert_row_below')` and filled with `setSourceDataAtCell`.
 * Returns the physical rows of the added rows.
 */
export function applySourceChanges(raw: HotInstance, changes: SourceChanges): number[] {
  const added: number[] = [];

  raw.batch(() => {
    if (changes.edits.length > 0) {
      raw.setSourceDataAtCell(changes.edits.map(edit => [edit.physicalRow, edit.prop, edit.value]) as never);
    }

    const visualRows: number[] = [];

    for (const physicalRow of changes.removed) {
      const visualRow = raw.toVisualRow(physicalRow);

      if (visualRow === null || visualRow < 0) {
        warn(`[pivot] Source row ${physicalRow} is not visible in the raw grid and was not removed.`);
      } else {
        visualRows.push(visualRow);
      }
    }

    for (const visualRow of visualRows.sort((a, b) => b - a)) {
      raw.alter('remove_row', visualRow);
    }

    if (changes.added.length > 0) {
      const firstNewRow = raw.countSourceRows();

      // No index: the rows are appended after the last source row, so no physical index moves.
      raw.alter('insert_row_below', undefined, changes.added.length);
      added.push(...changes.added.map((_, offset) => firstNewRow + offset));

      const cells = changes.added.flatMap((row, offset) => Object.entries(row)
        .map(([prop, value]) => [firstNewRow + offset, prop, value]));

      if (cells.length > 0) {
        raw.setSourceDataAtCell(cells as never);
      }
    }
  });

  return added;
}
