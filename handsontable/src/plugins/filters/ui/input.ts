import {
  LEGACY_INPUT_CLASS, LEGACY_INPUT_ICON_CLASS, PANEL_INPUT_CLASS, PANEL_INPUT_ICON_CLASS,
} from '../classNames';
import type { HotInstance } from '../../../core/types';
import { addClass, eventTargetEl, setAttribute } from '../../../helpers/dom/element';
import { A11Y_LABELED_BY } from '../../../helpers/a11y';
import { arrayEach } from '../../../helpers/array';
import { createControlId } from '../../../utils/ui/controls/ids';
import { createSearchInput, createTextInput } from '../../../utils/ui/controls/textInput';
import type { TextInputHandle } from '../../../utils/ui/controls/types';
import { createUiContext } from '../../../utils/ui/context';
import { syncIcon } from '../../../themes/engine/icons';
import { BaseUI } from './_base';

const EVENTS_TO_REGISTER = ['click', 'input', 'keydown', 'keypress', 'keyup', 'focus', 'blur', 'change'];

/**
 * A text field of the Filters panel: a thin adapter that keeps the `BaseUI` API the components use (the
 * `keydown`, `input` and `change` local hooks, `setType()`, `focus()`, `element`) over the text input and
 * the search input of the shared UI layer (`utils/ui/controls/textInput.ts`). The element is the shared field
 * (`div.ht-field`) itself, with the panel's class names on it (`htUIInput` and the owner's): a 19.x selector such as
 * `.htUIInput input` still reaches the input. The field's `label` is visually hidden: the placeholder is never the
 * name.
 *
 * @private
 * @class InputUI
 */
export class InputUI extends BaseUI {
  /**
   * The text input of the shared UI layer.
   *
   * @type {TextInputHandle|null}
   */
  #field: TextInputHandle | null = null;

  /**
   * Initializes the input UI component and registers event hooks for keyboard interaction.
   *
   * Options: `label` (the field's hidden label, a phrase key or text), `placeholder`, `type`, `value`,
   * `search` (a search field, with the search icon), `labelledBy` (an id that names the field while
   * `ariaTags` is on), and `className`.
   */
  constructor(hotInstance: HotInstance, options: Record<string, unknown>) {
    super(hotInstance, { placeholder: '', type: 'text', ...options, wrapIt: false });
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
   * Gets the native `input` element, or `null` before the component is built.
   *
   * @returns {HTMLInputElement|null}
   */
  getInputElement() {
    return this.#field?.control ?? null;
  }

  /**
   * Build DOM structure.
   */
  build() {
    if (!this._element || !this.hot || !this.eventManager) {
      return;
    }

    const { hot, eventManager } = this;
    const options = this.options;
    const fieldOptions = {
      ...createUiContext(hot, eventManager),
      id: createControlId(hot, 'filters-input'),
      label: String(this.translateIfPossible(options.label ?? options.placeholder) ?? ''),
      hideLabel: true,
      placeholder: String(this.translateIfPossible(options.placeholder) ?? ''),
    };
    const field = options.search === true
      ? createSearchInput(fieldOptions)
      : createTextInput({ ...fieldOptions, type: String(options.type ?? 'text') });
    const input = field.control;

    // The field is the element: the `div` the base class made is dropped before it reaches the document.
    this._element = field.element;
    // Prevents `hot.unlisten()` when the field is pressed (see `BaseUI#build()`).
    this._element.dataset.hotInput = 'true';
    input.dataset.hotInput = 'true';
    addClass(this._element, [PANEL_INPUT_CLASS, LEGACY_INPUT_CLASS]);

    if (typeof options.className === 'string' && options.className) {
      addClass(this._element, options.className);
    }

    // The 19.x class of the element that held the search icon stays on the shared field's icon as a legacy name.
    field.controlBox.querySelector('.ht-field__icon')?.classList.add(PANEL_INPUT_ICON_CLASS, LEGACY_INPUT_ICON_CLASS);

    arrayEach(EVENTS_TO_REGISTER, (eventName: string) => {
      eventManager.addEventListener(input, eventName, event => this.runLocalHooks(eventName, event, this));
    });

    this.#field = field;

    this.update();
  }

  /**
   * Update element.
   */
  update() {
    if (!this.isBuilt() || !this.#field) {
      return;
    }

    const input = this.#field.control;
    const type = String(this.options.type ?? 'text');
    const value = String(this.translateIfPossible(this.options.value) ?? '');

    // A search field keeps its own type.
    if (this.options.search !== true && input.type !== type) {
      input.type = type;
    }

    input.placeholder = String(this.translateIfPossible(this.options.placeholder) ?? '');

    const label = String(this.translateIfPossible(this.options.label ?? this.options.placeholder) ?? '');

    if (this.#field.label.textContent !== label) {
      this.#field.label.textContent = label;
    }

    // Written only when it differs: `update()` runs on every read of `element`, and a write moves the caret.
    if (input.value !== value) {
      input.value = value;
    }

    if (typeof this.options.labelledBy === 'string' && this.hot?.getSettings().ariaTags) {
      setAttribute(input, [A11Y_LABELED_BY(this.options.labelledBy)]);
    }
  }

  /**
   * Re-applies the theme's current icon mapping to the search icon (called on every menu show). A no-op for a
   * field without one, and unless the theme's icons revision moved.
   */
  refreshIcons() {
    if (this.hot && this.#field && this.options.search === true) {
      syncIcon(this.hot, this.#field.controlBox, LEGACY_INPUT_ICON_CLASS, 'search', {
        className: `ht-field__icon ${PANEL_INPUT_ICON_CLASS}`,
      });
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
      if (changed && this.#field) {
        this.options.value = this.#field.control.value;
      }
    }
  }

  /**
   * Focus element.
   */
  focus() {
    if (this.isBuilt()) {
      this.#field?.focus();
    }
  }

  /**
   * Destroys the component and the shared field.
   */
  destroy() {
    this.#field?.destroy();
    this.#field = null;
    super.destroy();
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
