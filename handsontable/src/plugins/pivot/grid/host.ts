import type { HotInstance } from '../../../core/types';
import type { PivotViewModel } from './viewModel';

/**
 * A place that shows the pivot view. The plugin talks to it only through this interface, so the view
 * can live in the grid area of the source grid (`NestedGridHost`) or, later, in a place of its own
 * (a sheet of the SheetsBar plugin).
 */
export interface PivotViewHost {
  /**
   * Makes the pivot view visible in place of the source rows. With `render: false` the caller renders
   * right after (`update()` does).
   */
  show(render?: boolean): void;
  /**
   * Loads a view model into the view. Works while the view is hidden too.
   */
  update(model: PivotViewModel): void;
  /**
   * Brings the source rows back.
   */
  hide(): void;
  /**
   * Tells whether the pivot view is the one shown.
   */
  isShown(): boolean;
  /**
   * Returns the Handsontable instance that renders the pivot view. Its rows are the pivot tree and
   * its columns follow `PivotViewModel#columnKeys`.
   */
  getGrid(): HotInstance;
  /**
   * Applies a theme the source grid switched to.
   */
  useTheme(themeName: string | null | undefined): void;
  /**
   * Follows the options of the source grid a view depends on (its size, language, and locale), after
   * an `updateSettings()` call that carried `changed`.
   */
  syncSettings(changed: object): void;
  /**
   * Releases everything the host created. The source rows are shown again.
   */
  destroy(): void;
}
