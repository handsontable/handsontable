import {
  LEGACY_OPERATORS_CLASS, PANEL_OPERATORS_CLASS,
} from '../classNames';
import type { HotInstance } from '../../../core/types';
import { addClass, eventTargetEl, isHTMLElement } from '../../../helpers/dom/element';
import { throwWithCause } from '../../../helpers/errors';
import { arrayEach } from '../../../helpers/array';
import { toSingleLine } from '../../../helpers/templateLiteralTag';
import { BaseComponent } from './_base';
import { getOperationName } from '../logicalOperationRegisterer';
import { OPERATION_ID as OPERATION_AND } from '../logicalOperations/conjunction';
import { OPERATION_ID as OPERATION_OR } from '../logicalOperations/disjunction';
import { OPERATION_ID as OPERATION_OR_THEN_VARIABLE } from '../logicalOperations/disjunctionWithExtraCondition';
import * as C from '../../../i18n/constants';
import { RadioGroupUI } from '../ui/radioGroup';
import type { BaseUI } from '../ui/_base';

const SELECTED_AT_START_ELEMENT_INDEX = 0;

/**
 * @private
 * @class OperatorsComponent
 */
export class OperatorsComponent extends BaseComponent {
  /**
   * The name of the component.
   *
   * @type {string}
   */
  name = '';

  /**
   * Initializes the operators component with the given ID and display name, and builds the operators UI element.
   */
  constructor(hotInstance: HotInstance, options: {
    id: string; name: string; hiddenWhen?: (() => boolean);
  }) {
    super(hotInstance, {
      id: options.id,
      stateless: false,
      hiddenWhen: options.hiddenWhen,
    });

    this.name = options.name;

    this.buildOperatorsElement(hotInstance);
  }

  /**
   * Draws the component into its element of the Filters panel.
   *
   * @param {HTMLElement} element The component's element.
   */
  renderInto(element: HTMLElement) {
    addClass(element, [PANEL_OPERATORS_CLASS, LEGACY_OPERATORS_CLASS]);

    arrayEach(this.elements as BaseUI[], (ui: BaseUI) => {
      const el = ui.element;

      if (el) {
        element.appendChild(el);
      }
    });
  }

  /**
   * Add the radio group of the operators to the component: one Tab stop, and the arrow keys between And and Or.
   *
   * @private
   */
  buildOperatorsElement(hotInstance: HotInstance) {
    const operationKeys = [OPERATION_AND, OPERATION_OR];
    const group = new RadioGroupUI(hotInstance, {
      legend: C.FILTERS_LABELS_OPERATOR,
      choices: operationKeys.map(operation => ({ value: operation, label: getOperationName(operation) })),
      value: operationKeys[SELECTED_AT_START_ELEMENT_INDEX],
    });

    group.addLocalHook('change', (event: Event) => this.#onRadioInputChange(event));
    this.elements.push(group);
  }

  /**
   * The radio group of the operators.
   *
   * @returns {RadioGroupUI}
   */
  #getGroup(): RadioGroupUI {
    return this.elements[0] as RadioGroupUI;
  }

  /**
   * Set state of operators component to check radio input at specific `index`.
   *
   * @param {number} searchedIndex Index of radio input to check.
   */
  setChecked(searchedIndex: number) {
    const operationKeys = [OPERATION_AND, OPERATION_OR];

    if (searchedIndex < 0 || searchedIndex >= operationKeys.length) {
      throwWithCause(toSingleLine`Radio button with index ${searchedIndex} doesn't exist.`);
    }

    this.#getGroup().setValue(operationKeys[searchedIndex]);
  }

  /**
   * Get `id` of active operator.
   *
   * @returns {string}
   */
  getActiveOperationId(): string {
    return String(this.#getGroup().getValue() ?? OPERATION_AND);
  }

  /**
   * Export state of the component (get selected operator).
   *
   * @returns {string} Returns `id` of selected operator.
   */
  getState() {
    return this.getActiveOperationId();
  }

  /**
   * Set state of the component.
   *
   * @param {object} value State to restore.
   */
  setState(value?: unknown) {
    this.reset();

    if (value && this.getActiveOperationId() !== value) {
      this.#getGroup().setValue(value);
    }
  }

  /**
   * Update state of component.
   *
   * @param {string} [operationId='conjunction'] Id of selected operation.
   * @param {number} column Physical column index.
   */
  updateState(operationId: string = OPERATION_AND, column: number) {
    let selectedOperationId = operationId;

    if (selectedOperationId === OPERATION_OR_THEN_VARIABLE) {
      selectedOperationId = OPERATION_OR;
    }

    this.state?.setValueAtIndex(column, selectedOperationId);
  }

  /**
   * Reset elements to their initial state.
   */
  reset() {
    this.setChecked(SELECTED_AT_START_ELEMENT_INDEX);
  }

  /**
   * OnChange listener.
   *
   * @param {Event} event The DOM event object.
   */
  #onRadioInputChange(event: Event) {
    this.setState(eventTargetEl<HTMLInputElement>(event)!.value);
  }
}
