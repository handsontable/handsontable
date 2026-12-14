import { A11Y_DISABLED } from '../../../helpers/a11y';
import { createIcon, stampIconRevision } from '../../../themes/engine/icons';
import type { IconOptions } from '../../../themes/engine/icons';
import type { IconKey } from '../../../themes/types';
import type { UiContext } from '../types';

/**
 * A native control that has the `disabled` property.
 */
export type DisableableElement =
  HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLFieldSetElement;

/**
 * The attribute that holds the disabled state of a control that keeps its Tab stop. It is the
 * source of truth; `aria-disabled` only mirrors it, and only while `ariaTags` is on.
 */
export const FOCUSABLE_DISABLED_ATTRIBUTE = 'data-ht-disabled';

/**
 * Sets the disabled state of a control.
 *
 * A control that must stay reachable by Tab while it is unavailable keeps its focus: the state goes
 * into `data-ht-disabled`, and `aria-disabled` mirrors it while `ariaTags` is on. Every other
 * control uses the native `disabled` attribute, which also removes it from the Tab order.
 *
 * @param {HTMLElement} control The native control.
 * @param {boolean} disabled The new state.
 * @param {object} options How the state is written.
 * @param {boolean} options.ariaTags Whether ARIA states may be written.
 * @param {boolean} [options.keepFocusable=false] Keep the Tab stop.
 */
export function setControlDisabled(
  control: DisableableElement,
  disabled: boolean,
  { ariaTags, keepFocusable = false }: { ariaTags: boolean; keepFocusable?: boolean }
): void {
  if (!keepFocusable) {
    control.disabled = disabled;

    return;
  }

  control.toggleAttribute(FOCUSABLE_DISABLED_ATTRIBUTE, disabled);

  const [name] = A11Y_DISABLED();

  if (disabled && ariaTags) {
    control.setAttribute(name, 'true');
  } else {
    control.removeAttribute(name);
  }
}

/**
 * Tells whether a control is unavailable in either disabled model. It never reads ARIA, so the
 * answer is the same with `ariaTags` off.
 *
 * @param {HTMLElement} control The native control.
 * @returns {boolean}
 */
export function isControlDisabled(control: DisableableElement): boolean {
  return control.disabled || control.hasAttribute(FOCUSABLE_DISABLED_ATTRIBUTE);
}

/**
 * Sets a boolean ARIA state, or removes the attribute for `null`. Writes nothing while `ariaTags`
 * is off.
 *
 * @param {HTMLElement} element The element that carries the state.
 * @param {Function} attribute The `helpers/a11y.ts` factory of the attribute, such as `A11Y_EXPANDED`.
 * @param {boolean|null} value The state, or `null` to remove the attribute.
 * @param {boolean} ariaTags Whether ARIA states may be written.
 */
export function setAriaState(
  element: HTMLElement,
  attribute: (value: boolean) => [string, unknown],
  value: boolean | null,
  ariaTags: boolean
): void {
  const [name] = attribute(true);

  if (value === null || !ariaTags) {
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
 * Creates an icon for a control, drawn by the theme of the context's icon host when it has one.
 *
 * @param {object} context The context (`rootDocument` and, optionally, `iconHost`).
 * @param {string} name The icon name.
 * @param {object} [iconOptions] See `IconOptions`.
 * @returns {HTMLElement}
 */
export function createControlIcon(
  context: Pick<UiContext, 'rootDocument' | 'iconHost'>, name: IconKey, iconOptions?: IconOptions
): HTMLElement {
  const host = context.iconHost ?? { rootDocument: context.rootDocument, themeManager: null };
  const icon = createIcon(host, name, iconOptions);

  // A surface that keeps its icons with `syncIcon()` would otherwise apply the theme's mapping to
  // this element a second time on its first refresh.
  stampIconRevision(host, icon);

  return icon;
}
