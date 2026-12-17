import {
  LEGACY_RADIO_CLASS, LEGACY_RADIO_ICON_CLASS, PANEL_OPERATOR_ICON_CLASS, PANEL_OPERATOR_OPTION_CLASS,
} from '../classNames';
import type { HotInstance } from '../../../core/types';
import { addClass } from '../../../helpers/dom/element';
import { createControlId } from '../../../utils/ui/controls/ids';
import { createRadioGroup } from '../../../utils/ui/controls/radioGroup';
import type { RadioGroupHandle } from '../../../utils/ui/controls/types';
import { createUiContext } from '../../../utils/ui/context';
import { syncIcon } from '../../../themes/engine/icons';
import { BaseUI } from './_base';

export interface RadioGroupUIOptions {
  /**
   * The group's name, a phrase key of the `Filters:` namespace. It is the legend, kept for assistive
   * technology and hidden from view.
   */
  legend: string;
  /**
   * The choices: each value and its label, a phrase key or the text itself.
   */
  choices: { value: string; label: string }[];
  /**
   * The value checked at the start.
   */
  value: string;
}

/**
 * A radio group of the Filters panel: a thin adapter that keeps the `BaseUI` API the components use (the
 * `change` local hook, `focus()`, `element`) over the radio group of the shared UI layer
 * (`utils/ui/controls/radioGroup.ts`): a `fieldset` named by its hidden legend, one Tab stop, and the arrow
 * keys between its choices.
 *
 * @private
 * @class RadioGroupUI
 */
export class RadioGroupUI extends BaseUI {
  /**
   * The radio group of the shared UI layer.
   *
   * @type {RadioGroupHandle|null}
   */
  #group: RadioGroupHandle | null = null;

  /**
   * Initializes the radio group UI component.
   */
  constructor(hotInstance: HotInstance, options: RadioGroupUIOptions) {
    super(hotInstance, { ...options, wrapIt: false } as unknown as Record<string, unknown>);
  }

  /**
   * Build DOM structure.
   */
  build() {
    if (!this.hot || !this._element || !this.eventManager) {
      return;
    }

    const options = this.options as unknown as RadioGroupUIOptions;
    const group = createRadioGroup({
      ...createUiContext(this.hot, this.eventManager),
      name: createControlId(this.hot, 'filters-operator'),
      legend: String(this.translateIfPossible(options.legend)),
      hideLegend: true,
      options: options.choices.map(({ value, label }) => ({
        value,
        label: String(this.translateIfPossible(label)),
      })),
      value: String(this.options.value ?? options.value),
    });

    // The group is the element: the `div` the base class made is dropped before it reaches the document.
    this._element = group.element;
    // Prevents `hot.unlisten()` when a radio is pressed (see `BaseUI#build()`).
    this._element.dataset.hotInput = 'true';
    group.element.querySelectorAll<HTMLElement>('label, input').forEach((element) => {
      element.dataset.hotInput = 'true';
    });
    // The 19.x names of a radio and of its dot stay on the shared radio as legacy names, beside the panel's own.
    group.element.querySelectorAll('.ht-radio')
      .forEach(radio => addClass(radio as HTMLElement, [PANEL_OPERATOR_OPTION_CLASS, LEGACY_RADIO_CLASS]));
    group.element.querySelectorAll('.ht-radio .ht-icon')
      .forEach(icon => addClass(icon as HTMLElement, [PANEL_OPERATOR_ICON_CLASS, LEGACY_RADIO_ICON_CLASS]));

    this.eventManager.addEventListener(group.element, 'change', (event: Event) => {
      this.options.value = group.getValue();
      this.runLocalHooks('change', event, this);
    });

    this.#group = group;
  }

  /**
   * Update element: the legend and the choice labels follow the grid's language, which can change while the
   * plugin keeps its controls. A text is written only when it differs, as `update()` runs on every read of
   * `element`.
   */
  update() {
    if (!this.isBuilt() || !this.#group) {
      return;
    }

    const options = this.options as unknown as RadioGroupUIOptions;
    const { element } = this.#group;
    const legend = element.querySelector('legend');
    const legendText = String(this.translateIfPossible(options.legend));

    if (legend && legend.textContent !== legendText) {
      legend.textContent = legendText;
    }

    element.querySelectorAll<HTMLInputElement>('.ht-radio__input').forEach((input) => {
      const choice = options.choices.find(({ value }) => value === input.value);
      const text = input.closest('.ht-radio')?.querySelector('.ht-radio__label');

      if (!choice || !text) {
        return;
      }

      const labelText = String(this.translateIfPossible(choice.label));

      if (text.textContent !== labelText) {
        text.textContent = labelText;
      }
    });
  }

  /**
   * Gets the checked value.
   *
   * @returns {string|null}
   */
  getValue() {
    return this.#group?.getValue() ?? (this.options.value as string | null);
  }

  /**
   * Checks the choice with the value.
   *
   * @param {string} value The value of the choice.
   */
  setValue(value: unknown) {
    this.options.value = value;
    this.#group?.setValue(String(value));
  }

  /**
   * Re-applies the theme's current icon mapping to the dots. The group is built once and reused for the
   * life of the plugin, so this is what lets a runtime `icons` remap reach it (called on every menu show).
   * A no-op unless the theme's icons revision moved.
   */
  refreshIcons() {
    const { hot } = this;

    if (!hot || !this.#group) {
      return;
    }

    this.#group.element.querySelectorAll<HTMLElement>('.ht-radio').forEach((radio) => {
      syncIcon(hot, radio, LEGACY_RADIO_ICON_CLASS, 'radio', { className: PANEL_OPERATOR_ICON_CLASS });
    });
  }

  /**
   * Focus element: the checked choice.
   */
  focus() {
    if (this.isBuilt()) {
      this.#group?.focus();
    }
  }

  /**
   * Destroys the component and the shared group.
   */
  destroy() {
    this.#group?.destroy();
    this.#group = null;
    super.destroy();
  }
}
