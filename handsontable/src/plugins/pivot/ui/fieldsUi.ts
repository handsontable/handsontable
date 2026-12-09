import type { PivotFieldsUi } from '../types';
import { destroyPivotMenu } from './common/menu';
import { closeValueFilter } from './common/valueFilter';
import type { PivotUiContext } from './context';
import { createSidebar } from './sidebar/sidebar';
import { createToolbar } from './toolbar/toolbar';

/**
 * A mounted fields UI: the field pane or the zone bar.
 */
export interface FieldsUi {
  /**
   * Opens the UI when it is closed: the field pane expands from its strip. The zone bar is always open.
   */
  open(): void;
  /**
   * Moves the focus to the UI: to its Pivot switch.
   */
  focus(): void;
  /**
   * Takes the UI out of its layout slot and removes its listeners and controller subscriptions.
   */
  destroy(): void;
}

/**
 * The state of the fields UI that outlives one mount. The plugin keeps one object for its whole life,
 * so an `updateSettings({ pivot })`, which builds a new controller and a new UI, keeps it.
 */
export interface FieldsUiState {
  /**
   * Whether the field pane is collapsed to its strip.
   */
  collapsed: boolean;
}

/**
 * Creates the state a fields UI starts with.
 *
 * @returns {FieldsUiState}
 */
export function createFieldsUiState(): FieldsUiState {
  return { collapsed: false };
}

/**
 * Mounts the fields UI the `fieldsUi` option names in a layout slot of the source grid: the field pane
 * in the `end` slot, or the zone bar in the `top` slot. The slots stay visible while the pivot view
 * replaces the table area, so the UI is registered once and never moves.
 *
 * @param {PivotUiContext} ctx The context of the fields UI.
 * @param {PivotFieldsUi} kind Which fields UI to mount.
 * @param {FieldsUiState} state The state that outlives the mount.
 * @returns {FieldsUi}
 */
export function mountFieldsUi(ctx: PivotUiContext, kind: PivotFieldsUi, state: FieldsUiState): FieldsUi {
  const ui = kind === 'toolbar' ? createToolbar(ctx, state) : createSidebar(ctx, state);

  return {
    open() {
      ui.open();
    },
    focus() {
      ui.focus();
    },
    destroy() {
      closeValueFilter(ctx);
      destroyPivotMenu(ctx);
      ui.destroy();
    },
  };
}
