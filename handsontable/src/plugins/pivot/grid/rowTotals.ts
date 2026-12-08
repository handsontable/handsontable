import type { HotInstance } from '../../../core/types';
import type { PivotRow } from '../engine';

/**
 * Tells whether the pivot grid shows the value cells of `node` (at `physicalRow`): always, except for a
 * group row whose totals show only while it is collapsed (`__totalsWhen: 'collapsed'`), which shows
 * them only while its children are collapsed. `areChildrenCollapsed` is vacuously `true` for a row
 * without children, which a group row never is.
 */
export function showsRowValues(grid: HotInstance, physicalRow: number, node: Pick<PivotRow, '__totalsWhen'>): boolean {
  if (node.__totalsWhen !== 'collapsed') {
    return true;
  }

  return grid.getPlugin('nestedRows').collapsingUI?.areChildrenCollapsed(physicalRow) === true;
}
