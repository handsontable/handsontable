import type { PivotUiContext } from '../context';

/**
 * The Pivot switch of the fields UI: shows the pivot view or the source rows, and tells assistive
 * technology which one the grid shows now. The focus stays on the switch, so nothing else reads the
 * change of the grid area.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 */
export function togglePivotView(ctx: PivotUiContext): void {
  const { controller, labels } = ctx;

  if (controller.isPivotOn()) {
    controller.disablePivot();
  } else {
    controller.enablePivot();
  }

  ctx.announce(controller.isPivotOn() ? labels.announce.viewShown() : labels.announce.sourceShown());
}
