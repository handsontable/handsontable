import type { PivotUiContext } from '../context';
import { createIcon, createIconButton } from './controls';

const BLOCK = 'ht-pivot-pill';

/**
 * The attribute of a pill (or of a ghost that wears the pill's class) that will be removed on drop.
 */
export const PILL_REMOVING_ATTRIBUTE = 'data-ht-pivot-removing';

/**
 * Options of `createPill`.
 */
export interface PillOptions {
  /**
   * The text of the pill, already translated.
   */
  text: string;
  /**
   * Starts the label with the `grip` icon (Rows, Columns, and Values pills, field rows).
   */
  draggable?: boolean;
  /**
   * Adds the remove button (the chip close icon), named "Remove <text>".
   */
  removable?: boolean;
}

/**
 * The parts of a pill. Hosts add their own contract classes and data attributes to them.
 */
export interface Pill {
  /**
   * The pill element.
   */
  root: HTMLSpanElement;
  /**
   * The label button: grip (when draggable) and text. What activating it does is up to the host.
   */
  label: HTMLButtonElement;
  /**
   * The text box inside the label; it truncates with an ellipsis.
   */
  text: HTMLSpanElement;
  /**
   * The remove button, or `null` for a pill that cannot be removed.
   */
  remove: HTMLButtonElement | null;
  /**
   * Removes the pill element and the listeners its controls added.
   */
  destroy(): void;
}

/**
 * Creates a pill: grip · label · remove button. It has no arrow and no menu of its own. The icons
 * are `aria-hidden`, so the label's `textContent` is the text.
 *
 * A draggable pill holds the chip close icon next to its grip, hidden until the pill is marked as
 * "will be removed" (`setPillRemoving`), so the swap needs no theme-specific style.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {PillOptions} options The pill options.
 * @returns {Pill}
 */
export function createPill(ctx: PivotUiContext, options: PillOptions): Pill {
  const { rootDocument } = ctx.ui;
  const root = rootDocument.createElement('span');
  const label = rootDocument.createElement('button');
  const text = rootDocument.createElement('span');

  root.className = BLOCK;
  label.type = 'button';
  label.className = `${BLOCK}__label`;
  text.className = `${BLOCK}__text`;
  text.textContent = options.text;

  if (options.draggable) {
    label.appendChild(createIcon(ctx, 'grip', { className: `${BLOCK}__grip` }));
    label.appendChild(createIcon(ctx, 'chipClose', { className: `${BLOCK}__removing-icon` }));
  }

  label.appendChild(text);
  root.appendChild(label);

  const removeButton = options.removable ? createIconButton(ctx, {
    icon: 'chipClose',
    label: ctx.labels.removePill(options.text),
    className: `${BLOCK}__remove`,
  }) : null;

  if (removeButton) {
    root.appendChild(removeButton.element);
    root.classList.add(`${BLOCK}--removable`);
  }

  return {
    root,
    label,
    text,
    remove: removeButton ? removeButton.control : null,
    destroy: () => {
      removeButton?.destroy();
      root.remove();
    },
  };
}

/**
 * Shows or clears the "will be removed" state of a dragged pill (or of a ghost that wears the
 * pill's class): its content fades, and its grip gives way to the remove icon.
 *
 * @param {HTMLElement} el The pill element.
 * @param {boolean} removing The new state.
 */
export function setPillRemoving(el: HTMLElement, removing: boolean): void {
  el.toggleAttribute(PILL_REMOVING_ATTRIBUTE, removing);
}
