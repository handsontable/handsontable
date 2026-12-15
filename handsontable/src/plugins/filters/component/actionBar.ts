import {
  LEGACY_ACTIONS_CLASS,
  LEGACY_BUTTON_CANCEL_CLASS,
  LEGACY_BUTTON_CLASS,
  LEGACY_BUTTON_OK_CLASS,
  PANEL_ACTIONS_CLASS,
  PANEL_BUTTON_CANCEL_MODIFIER,
  PANEL_BUTTON_CLASS,
  PANEL_BUTTON_OK_MODIFIER,
} from '../classNames';
import type { HotInstance } from '../../../core/types';
import { addClass, isHTMLElement } from '../../../helpers/dom/element';
import { arrayEach } from '../../../helpers/array';
import * as C from '../../../i18n/constants';
import { BaseComponent } from './_base';
import { ButtonUI } from '../ui/button';

/**
 * @private
 * @class ActionBarComponent
 */
export class ActionBarComponent extends BaseComponent {
  /**
   * The name of the component.
   *
   * @type {string}
   */
  name = '';

  /**
   * Returns the identifier string for the OK action button.
   */
  static get BUTTON_OK() {
    return 'ok';
  }
  /**
   * Returns the identifier string for the Cancel action button.
   */
  static get BUTTON_CANCEL() {
    return 'cancel';
  }

  /**
   * Initializes the action bar component with OK and Cancel buttons.
   */
  constructor(hotInstance: HotInstance, options: {
    id: string; name: string; hiddenWhen?: (() => boolean);
  }) {
    super(hotInstance, {
      id: options.id,
      stateless: true,
      hiddenWhen: options.hiddenWhen,
    });

    this.name = options.name;

    // The shared buttons of the UI layer, with the 19.x class names on them. `htUIInput` stays off: it would pull the
    // 19.x text field rules onto a button.
    this.elements.push(
      new ButtonUI(hotInstance, {
        label: C.FILTERS_BUTTONS_OK,
        variant: 'primary',
        className: [
          PANEL_BUTTON_CLASS, PANEL_BUTTON_OK_MODIFIER, LEGACY_BUTTON_CLASS, LEGACY_BUTTON_OK_CLASS,
        ].join(' '),
        identifier: ActionBarComponent.BUTTON_OK
      })
    );
    this.elements.push(
      new ButtonUI(hotInstance, {
        label: C.FILTERS_BUTTONS_CANCEL,
        variant: 'secondary',
        className: [
          PANEL_BUTTON_CLASS, PANEL_BUTTON_CANCEL_MODIFIER,
          LEGACY_BUTTON_CLASS, LEGACY_BUTTON_CANCEL_CLASS,
        ].join(' '),
        identifier: ActionBarComponent.BUTTON_CANCEL
      })
    );
    this.registerHooks();
  }

  /**
   * Register all necessary hooks.
   *
   * @private
   */
  registerHooks() {
    arrayEach(this.elements, (element) => {
      (element as ButtonUI)
        .addLocalHook('click', (event: Event, button: ButtonUI) => this.#onButtonClick(event, button));
    });
  }

  /**
   * Draws the component into its element of the Filters panel.
   *
   * @param {HTMLElement} element The component's element.
   */
  renderInto(element: HTMLElement) {
    addClass(element, [PANEL_ACTIONS_CLASS, LEGACY_ACTIONS_CLASS]);

    arrayEach(this.elements, (ui) => {
      const el = (ui as ButtonUI).element;

      if (el) {
        element.appendChild(el);
      }
    });
  }

  /**
   * Fire accept event.
   */
  accept() {
    this.runLocalHooks('accept');
  }

  /**
   * Fire cancel event.
   */
  cancel() {
    this.runLocalHooks('cancel');
  }

  /**
   * On button click listener.
   *
   * @param {Event} event DOM event.
   * @param {ButtonUI} button ButtonUI object.
   */
  #onButtonClick(event: Event, button: ButtonUI) {
    if (button.options.identifier === ActionBarComponent.BUTTON_OK) {
      this.accept();
    } else {
      this.cancel();
    }
  }
}
