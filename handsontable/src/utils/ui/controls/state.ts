import { createIcon } from '../../../themes/engine/icons';
import type { IconOptions } from '../../../themes/engine/icons';
import type { IconKey } from '../../../themes/types';
import type { ControlOptions } from './types';

/**
 * A native control that has the `disabled` property.
 */
export type DisableableElement =
  HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLFieldSetElement;

/**
 * Sets the disabled state of a control.
 *
 * A control that must stay reachable by Tab while it is unavailable keeps its focus and says so
 * through `aria-disabled`. Every other control uses the native `disabled` attribute, which also
 * removes it from the Tab order.
 *
 * @param {HTMLElement} control The native control.
 * @param {boolean} disabled The new state.
 * @param {boolean} [keepFocusable=false] Use `aria-disabled` and keep the Tab stop.
 */
export function setControlDisabled(
  control: DisableableElement, disabled: boolean, keepFocusable: boolean = false
): void {
  if (!keepFocusable) {
    control.disabled = disabled;

    return;
  }

  if (disabled) {
    control.setAttribute('aria-disabled', 'true');
  } else {
    control.removeAttribute('aria-disabled');
  }
}

/**
 * Tells whether a control is unavailable in either disabled model.
 *
 * @param {HTMLElement} control The native control.
 * @returns {boolean}
 */
export function isControlDisabled(control: DisableableElement): boolean {
  return control.disabled || control.getAttribute('aria-disabled') === 'true';
}

/**
 * Sets a boolean ARIA state, or removes the attribute for `null`.
 *
 * @param {HTMLElement} element The element that carries the state.
 * @param {string} name The attribute name, such as `aria-expanded`.
 * @param {boolean|null} value The state, or `null` to remove the attribute.
 */
export function setBooleanState(element: HTMLElement, name: string, value: boolean | null): void {
  if (value === null) {
    element.removeAttribute(name);
  } else {
    element.setAttribute(name, String(value));
  }
}

/**
 * Joins a block's class names with the caller's extra ones.
 *
 * @param {string} base The class names of the control.
 * @param {string} [extra] The caller's class names.
 * @returns {string}
 */
export function joinClassNames(base: string, extra?: string): string {
  return extra ? `${base} ${extra}` : base;
}

/**
 * Creates an icon for a control, drawn by the theme of the control's icon host when it has one.
 *
 * @param {object} options The control options (`rootDocument` and, optionally, `iconHost`).
 * @param {string} name The icon name.
 * @param {object} [iconOptions] See `IconOptions`.
 * @returns {HTMLElement}
 */
export function createControlIcon(
  options: Pick<ControlOptions, 'rootDocument' | 'iconHost'>, name: IconKey, iconOptions?: IconOptions
): HTMLElement {
  const host = options.iconHost ?? { rootDocument: options.rootDocument, themeManager: null };

  return createIcon(host, name, iconOptions);
}
