import { createSwitch } from '../../../../utils/ui/controls/switch';
import type { PivotUiContext } from '../context';

const BLOCK = 'ht-pivot-switch';

/**
 * Options of `createPivotSwitch`.
 */
export interface PivotSwitchOptions {
  /**
   * Whether the pivot view is shown.
   */
  on: boolean;
  /**
   * Called when the user turns the switch over. The switch keeps its state until the host calls
   * `setOn()`, so it never shows a state the pivot does not have.
   */
  onToggle(): void;
  /**
   * The visible name; `labels.pivot` by default.
   */
  label?: string;
  /**
   * Extra class names for a host's DOM contract.
   */
  className?: string;
}

/**
 * The handle of the Pivot switch.
 */
export interface PivotSwitch {
  /**
   * The switch: a native `button`, `role="switch"` while `ariaTags` is on.
   */
  element: HTMLButtonElement;
  /**
   * Updates the switch in place.
   *
   * @param {boolean} on Whether the pivot view is shown.
   */
  setOn(on: boolean): void;
  /**
   * Moves the focus to the switch.
   */
  focus(): void;
  /**
   * Removes the listener of the switch and its element.
   */
  destroy(): void;
}

/**
 * Creates the Pivot switch, which shows the source rows or the pivot view: the shared switch of
 * `utils/ui` (`ht-switch`) with the class `ht-pivot-switch`, followed by its label.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {PivotSwitchOptions} options The switch options.
 * @returns {PivotSwitch}
 */
export function createPivotSwitch(ctx: PivotUiContext, options: PivotSwitchOptions): PivotSwitch {
  let isOn = options.on;
  const handle = createSwitch({
    ...ctx.ui,
    label: options.label ?? ctx.labels.pivot,
    checked: isOn,
    className: options.className ? `${BLOCK} ${options.className}` : BLOCK,
  });

  handle.onToggle(() => {
    // The pivot decides: the state shown stays the one the host set last.
    handle.setChecked(isOn);
    options.onToggle();
  });

  return {
    element: handle.control,
    setOn: (on) => {
      isOn = on;
      handle.setChecked(on);
    },
    focus: () => handle.focus(),
    destroy: () => handle.destroy(),
  };
}
