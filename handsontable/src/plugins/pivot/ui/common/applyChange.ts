import type { PivotController } from '../../controller/controller';
import type { PivotConfig } from '../../engine';

/**
 * The part of `PivotController` that `applyChange` uses.
 */
export type ChangeTarget = Pick<PivotController, 'getConfig' | 'setConfig' | 'isPivotOn' | 'enablePivot'>;

/**
 * Applies a config change from any pivot UI: `setConfig`, then `enablePivot()` when the pivot is off,
 * so the first change that adds or moves a field shows the pivot. A change that leaves no field in
 * rows, columns, or values keeps the pivot off: turning it on would seed default fields over the
 * user's empty config.
 */
export function applyChange(controller: ChangeTarget, partial: Partial<PivotConfig>): void {
  controller.setConfig(partial);

  if (controller.isPivotOn()) {
    return;
  }

  const { rows, columns, values } = controller.getConfig();

  if (rows.length + columns.length + values.length > 0) {
    controller.enablePivot();
  }
}

/**
 * The part of `PivotController` that `resetLayout` uses.
 */
export type ResetTarget = Pick<PivotController, 'reset' | 'clearAllFilters'>;

/**
 * The Reset button of every pivot UI: empties rows, columns, values, and the sort, then clears every
 * raw filter. The pivot stays on or off as it was, and an emptied layout stays empty across a switch.
 * The layout goes first, so a filter pass while the pivot is on recomputes an empty config.
 */
export function resetLayout(controller: ResetTarget): void {
  controller.reset();
  controller.clearAllFilters();
}
