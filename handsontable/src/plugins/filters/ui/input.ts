import {
  LEGACY_INPUT_CLASS, LEGACY_INPUT_ICON_CLASS, PANEL_INPUT_CLASS, PANEL_INPUT_ICON_CLASS,
} from '../classNames';
import type { HotInstance } from '../../../core/types';
import { addClass, eventTargetEl, setAttribute } from '../../../helpers/dom/element';
import { A11Y_LABELED_BY } from '../../../helpers/a11y';
import { clone, extend } from '../../../helpers/object';
import type { BaseUIOptions } from './_base';
import { BaseUI } from './_base';

/**
 * @private
 * @class InputUI
 */
export class InputUI extends BaseUI {
  /**
   * Returns the default configuration options for the input UI component, including placeholder, type, and tab index.
   */
  static get DEFAULTS(): BaseUIOptions {
    return clone({
      placeholder: '',
      type: 'text',
      tagName: 'input',
    }) as BaseUIOptions;
  }

  /**
   * The reference to the input element.
   *
   * @type {HTMLInputElement}
   */
  #input: HTMLInputElement | null = null;

  /**
   * Initializes the input UI component and registers event hooks for keyboard interaction.
   */
  constructor(hotInstance: HotInstance, options: Record<string, unknown>) {
    super(hotInstance, extend(InputUI.DEFAULTS, options) as Record<string, unknown>);
    this.registerHooks();
  }

  /**
   * Register all necessary hooks.
   */
  registerHooks() {
    this.addLocalHook('keyup', (event: Event) => this.#onValueChange(event));
    this.addLocalHook('input', (event: Event) => this.#onValueChange(event));
    this.addLocalHook('change', (event: Event) => this.#onValueChange(event));
  }

  /**
   * Build DOM structure.
   */
  build() {
    super.build();

    if (!this._element || !this.hot) {
      return;
    }

    const icon = this.hot.rootDocument.createElement('div');

    this.#input = this._element.firstChild as HTMLInputElement;

    // A button's wrapper is `ht-filters-panel__button` (its owner names it); it keeps the 19.x input class only.
    addClass(this._element, this.options.type === 'button'
      ? [LEGACY_INPUT_CLASS]
      : [PANEL_INPUT_CLASS, LEGACY_INPUT_CLASS]);
    addClass(icon, [PANEL_INPUT_ICON_CLASS, LEGACY_INPUT_ICON_CLASS]);

    this._element.appendChild(icon);

    this.update();
  }

  /**
   * Update element.
   */
  update() {
    if (!this.isBuilt()) {
      return;
    }

    if (this.#input) {
      this.#input.type = String(this.options.type ?? 'text');
      this.#input.placeholder = String(this.translateIfPossible(this.options.placeholder) ?? '');
      this.#input.value = String(this.translateIfPossible(this.options.value) ?? '');

      if (typeof this.options.labelledBy === 'string' && this.hot?.getSettings().ariaTags) {
        setAttribute(this.#input, [A11Y_LABELED_BY(this.options.labelledBy)]);
      }
    }
  }

  /**
   * Set the type of the native input element (e.g. `text`, `date`, or `time`).
   */
  setType(type: string) {
    const changed = this.options.type !== type;

    this.options.type = type;

    if (this.isBuilt()) {
      this.update();

      // The native input blanks a value its new type cannot hold (e.g. `1/15/20` in a date input),
      // so the stored value follows it. Otherwise the condition would submit text the input hides.
      if (changed && this.#input) {
        this.options.value = this.#input.value;
      }
    }
  }

  /**
   * Focus element.
   */
  focus() {
    if (this.isBuilt()) {
      this.#input?.focus();
    }
  }

  /**
   * Synchronizes the stored value with the native input element. Listens to `keyup` for typed
   * characters and to `input`/`change` for values set without key presses, e.g. picked from the
   * native date or time picker.
   *
   * @param {Event} event The DOM event object.
   */
  #onValueChange(event: Event) {
    this.options.value = eventTargetEl<HTMLInputElement>(event)!.value;
  }
}
