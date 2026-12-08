import type { HotInstance } from '../../../core/types';
import type { PivotConfig, PivotResult } from '../engine';
import type { PivotView } from '../controller/controller';
import type { PivotViewHost } from './host';
import { buildPivotViewModel } from './viewModel';

/**
 * The controller's view: turns each engine result into a view model and hands it to a host. It holds
 * no grid of its own, so swapping the host changes where the pivot is shown and nothing else.
 */
export class PivotGridView implements PivotView {
  /**
   * The host that shows the view models.
   */
  #host: PivotViewHost;

  /**
   * @param {PivotViewHost} host The host that shows the pivot view.
   */
  constructor(host: PivotViewHost) {
    this.#host = host;
  }

  /**
   * Shows an engine result.
   *
   * @param {PivotResult} result The engine result.
   * @param {PivotConfig} config The config the result was computed from.
   */
  show(result: PivotResult, config: PivotConfig): void {
    this.#host.update(buildPivotViewModel(result, config));
  }

  /**
   * Shows the pivot view (`true`) or the source rows (`false`).
   *
   * @param {boolean} on `true` to show the pivot view.
   * @param {boolean} [render=true] `false` when the caller renders right after.
   */
  setVisible(on: boolean, render = true): void {
    if (on) {
      this.#host.show(render);
    } else if (this.#host.isShown()) {
      this.#host.hide();
    }
  }

  /**
   * Returns the Handsontable instance that renders the pivot view.
   *
   * @returns {HotInstance}
   */
  getGrid(): HotInstance {
    return this.#host.getGrid();
  }
}
