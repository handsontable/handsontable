import type { HotInstance } from '../../../core/types';
import { addClass } from '../../../helpers/dom/element';
import type { ButtonType } from '../../../helpers/uiButton';
import { createButton } from '../../../utils/ui/controls/button';
import type { ButtonHandle } from '../../../utils/ui/controls/types';
import { createUiContext } from '../../../utils/ui/context';
import { BaseUI } from './_base';

export interface ButtonUIOptions {
  /**
   * The button's text: a phrase key of the `Filters:` namespace, or the text itself.
   */
  label: string;
  /**
   * The variant of the shared button.
   */
  variant: ButtonType | 'ghost' | 'link';
  /**
   * The class names of the element around the button (the 19.x names stay on it as legacy names).
   */
  className?: string;
  /**
   * An identifier the owner reads back from the click hook.
   */
  identifier?: string;
}

/**
 * A button of the Filters panel: a thin adapter that keeps the `BaseUI` API the components use (the
 * `click` local hook, `focus()`, `element`) over the button of the shared UI layer
 * (`utils/ui/controls/button.ts`). The element is a `div` that carries the panel's class names, with the
 * shared `button` inside it.
 *
 * @private
 * @class ButtonUI
 */
export class ButtonUI extends BaseUI {
  /**
   * The button of the shared UI layer.
   *
   * @type {ButtonHandle|null}
   */
  #button: ButtonHandle | null = null;

  /**
   * Initializes the button UI component.
   */
  constructor(hotInstance: HotInstance, options: ButtonUIOptions) {
    super(hotInstance, { ...options, wrapIt: false } as unknown as Record<string, unknown>);
  }

  /**
   * Gets the native `button` element, or `null` before the component is built.
   *
   * @returns {HTMLButtonElement|null}
   */
  getButtonElement() {
    return this.#button?.control ?? null;
  }

  /**
   * Build DOM structure.
   */
  build() {
    if (!this.hot || !this._element || !this.eventManager) {
      return;
    }

    const options = this.options as unknown as ButtonUIOptions;
    const button = createButton({
      ...createUiContext(this.hot, this.eventManager),
      label: String(this.translateIfPossible(options.label)),
      variant: options.variant,
    });

    // Prevents `hot.unlisten()` when the button is pressed (see `BaseUI#build()`).
    this._element.dataset.hotInput = 'true';
    button.control.dataset.hotInput = 'true';

    if (options.className) {
      addClass(this._element, options.className);
    }

    button.onActivate(event => this.runLocalHooks('click', event, this));
    this.#button = button;
    this._element.appendChild(button.element);
  }

  /**
   * Update element: the label follows the grid's language.
   */
  update() {
    if (!this.isBuilt() || !this.#button) {
      return;
    }

    const text = String(this.translateIfPossible((this.options as unknown as ButtonUIOptions).label));

    if (this.#button.control.textContent !== text) {
      this.#button.setLabel(text);
    }
  }

  /**
   * Focus element.
   */
  focus() {
    if (this.isBuilt()) {
      this.#button?.focus();
    }
  }

  /**
   * Activate the button, as a click does.
   */
  activate() {
    this.#button?.control.click();
  }

  /**
   * Destroys the component and the shared button.
   */
  destroy() {
    this.#button?.destroy();
    this.#button = null;
    super.destroy();
  }
}
