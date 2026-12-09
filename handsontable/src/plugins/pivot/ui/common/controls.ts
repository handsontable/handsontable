import type { IconOptions } from '../../../../themes/engine/icons';
import type { IconKey } from '../../../../themes/types';
import { createButton } from '../../../../utils/ui/controls/button';
import { createControlIcon } from '../../../../utils/ui/controls/state';
import type { ButtonHandle } from '../../../../utils/ui/controls/types';
import type { PivotUiContext } from '../context';
import type { SwapBlock, Zone } from './actions';

const ZONE_LABEL_CLASS = 'ht-pivot-zone-label';
const SWAP_CLASS = 'ht-pivot-swap';

/**
 * The attribute a swap button carries while its glyph turns (`playSwapTurn`).
 */
export const SWAP_TURNING_ATTRIBUTE = 'data-ht-pivot-turning';

/**
 * The theme icon of each zone, so Filters, Columns, Rows, and Values tell apart at a glance.
 */
export const ZONE_ICONS: Readonly<Record<Zone, IconKey>> = {
  filters: 'pivotFilters',
  columns: 'pivotColumns',
  rows: 'pivotRows',
  values: 'pivotValues',
};

/**
 * The listener that waits for the end of a swap button's turn, by button, so a second turn replaces
 * the first one's listener.
 */
const turnListeners: WeakMap<HTMLElement, () => void> = new WeakMap();

/**
 * Creates an `aria-hidden` icon from the theme's icon set, drawn by the theme of the source grid.
 * `grip` marks an element that can be dragged.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {string} name The icon name.
 * @param {object} [options] See `IconOptions`.
 * @returns {HTMLElement}
 */
export function createIcon(ctx: PivotUiContext, name: IconKey, options?: IconOptions): HTMLElement {
  return createControlIcon(ctx.ui, name, options);
}

/**
 * Creates a zone's label: the zone's icon (`aria-hidden`) before `text`. Every UI that names a zone
 * uses it.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {string} zone The zone.
 * @param {string} text The translated name.
 * @param {string} [className] Extra class names of the host.
 * @returns {HTMLSpanElement}
 */
export function createZoneLabel(ctx: PivotUiContext, zone: Zone, text: string, className = ''): HTMLSpanElement {
  const { rootDocument } = ctx.ui;
  const label = rootDocument.createElement('span');

  label.className = className ? `${ZONE_LABEL_CLASS} ${className}` : ZONE_LABEL_CLASS;
  label.appendChild(createIcon(ctx, ZONE_ICONS[zone], { className: `${ZONE_LABEL_CLASS}__icon` }));
  label.appendChild(rootDocument.createTextNode(text));

  return label;
}

/**
 * Options of `createIconButton`.
 */
export interface IconButtonOptions {
  /**
   * The theme icon the button shows.
   */
  icon: IconKey;
  /**
   * The accessible name, already translated. The icon is hidden from assistive technology.
   */
  label: string;
  /**
   * Extra class names of the host.
   */
  className?: string;
  /**
   * Shows the label as a tooltip too.
   */
  tooltip?: boolean;
  /**
   * Mirrors the icon in right-to-left layouts (arrows, chevrons).
   */
  flipInRtl?: boolean;
  /**
   * The initial disabled state.
   */
  disabled?: boolean;
}

/**
 * Creates an icon button of the pivot UI: the shared button of `utils/ui` showing an icon alone,
 * with no border and no fill until the pointer is over it.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {IconButtonOptions} options The button options.
 * @returns {ButtonHandle}
 */
export function createIconButton(ctx: PivotUiContext, options: IconButtonOptions): ButtonHandle {
  const { icon, label, className, tooltip = false, flipInRtl = false, disabled = false } = options;
  const handle = createButton({
    ...ctx.ui, label, icon, iconOnly: true, ghost: true, className, flipInRtl, disabled,
  });

  if (tooltip) {
    handle.control.title = label;
  }

  return handle;
}

/**
 * Options of `createSwapButton`.
 */
export interface SwapButtonOptions {
  /**
   * Called when the enabled button is activated. Apply `swapAxes` here.
   */
  onSwap(): void;
  /**
   * The accessible name and tooltip; `labels.swapAxes` by default.
   */
  label?: string;
  /**
   * Extra class names of the host.
   */
  className?: string;
}

/**
 * Creates the "Swap rows and columns" icon button (the `swap` icon). Its accessible name stays the
 * label; `setSwapButtonState` disables it and puts the reason in the tooltip.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {SwapButtonOptions} options The button options.
 * @returns {ButtonHandle}
 */
export function createSwapButton(ctx: PivotUiContext, options: SwapButtonOptions): ButtonHandle {
  const label = options.label ?? ctx.labels.swapAxes;
  const handle = createIconButton(ctx, {
    icon: 'swap',
    label,
    tooltip: true,
    className: options.className ? `${SWAP_CLASS} ${options.className}` : SWAP_CLASS,
  });

  handle.control.dataset.label = label;
  handle.onActivate(() => options.onSwap());

  return handle;
}

/**
 * Enables the swap button (`null`), or disables it with the reason (`swapAxesBlock`) as its tooltip.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {HTMLButtonElement} button The button element of `createSwapButton` (`handle.control`).
 * @param {string|null} block Why the swap cannot run, or `null`.
 */
export function setSwapButtonState(ctx: PivotUiContext, button: HTMLButtonElement, block: SwapBlock): void {
  button.disabled = block !== null;
  button.title = block === 'empty' ? ctx.labels.nothingToSwap : (button.dataset.label ?? ctx.labels.swapAxes);
}

/**
 * Turns the swap icon half a turn (CSS, none under reduced motion). Call it on the button shown
 * after the swap: a host that re-renders replaces the activated one.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {HTMLElement|null} [button] The button element of `createSwapButton`.
 */
export function playSwapTurn(ctx: PivotUiContext, button: HTMLElement | null | undefined): void {
  if (!button) {
    return;
  }

  const done = (): void => {
    button.removeAttribute(SWAP_TURNING_ATTRIBUTE);
    turnListeners.get(button)?.();
    turnListeners.delete(button);
  };

  done();
  turnListeners.set(button, ctx.eventManager.addEventListener(button, 'animationend', done));
  button.setAttribute(SWAP_TURNING_ATTRIBUTE, '');
}
