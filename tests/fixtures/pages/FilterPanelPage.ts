import { type Locator, expect } from '@playwright/test';
import { type UiScope, escapeLabel } from './MenuPage';

/**
 * Which of the two "Filter by condition" selects: the first, or the second one under the operator.
 */
export type ConditionIndex = 1 | 2;

/**
 * How the two conditions combine: `conjunction` is AND, `disjunction` is OR.
 */
export type FilterOperator = 'conjunction' | 'disjunction';

/**
 * Page object for the Filters panel inside the column menu: the two condition selects with their
 * inputs, the AND/OR operator, the value list with its search box, and the OK and Cancel buttons.
 *
 * Today the panel is a set of rows of the column menu's nested grid; the condition list is the
 * listbox of a list select, and the value list is a list of checkboxes. This class hides that DOM from the
 * specs. When the panel is rebuilt as semantic DOM, only this file changes.
 *
 * The panel is the visible column menu. The open condition list is read from the scope, so give each
 * grid that uses Filters a scope of its own.
 *
 * Keys stay with `page.keyboard` in the spec: nothing here presses a key.
 */
export class FilterPanelPage {
  readonly scope: UiScope;
  readonly #panel: Locator;
  readonly #valueSearch: Locator;
  readonly #valueRows: Locator;
  readonly #okButton: Locator;
  readonly #cancelButton: Locator;

  /**
   * Builds the page object for the Filters panel.
   *
   * @param {UiScope} scope Where the column menu renders: the page, the frame of the grid, or the
   *   `uiContainer` element when that sits in another document.
   */
  constructor(scope: UiScope) {
    this.scope = scope;
    this.#panel = scope.locator('.htDropdownMenu:not([class*="htDropdownMenuSub_"])').filter({ visible: true });
    this.#valueSearch = this.#panel.locator('.htUIMultipleSelectSearch input');
    this.#valueRows = this.#panel.locator('.htUIMultipleSelect .ht-filters-value-list > li');
    this.#okButton = this.#panel.locator('.htUIButtonOK button');
    this.#cancelButton = this.#panel.locator('.htUIButtonCancel button');
  }

  /**
   * Waits for the panel to be open, with its value list drawn.
   */
  async expectOpen(): Promise<void> {
    await expect(this.#panel).toBeVisible();
    await expect(this.#panel.locator('.htUIMultipleSelect')).toBeVisible();
  }

  /**
   * Waits for the panel to be closed.
   */
  async expectClosed(): Promise<void> {
    await expect(this.#panel).toBeHidden();
  }

  /**
   * The row of one condition, with its select and inputs.
   *
   * @param {ConditionIndex} n Which condition.
   * @returns {Locator} The row.
   */
  #conditionRow(n: ConditionIndex): Locator {
    return this.#panel.locator('.htFiltersMenuCondition').nth(n - 1);
  }

  /**
   * The button of one condition select. It carries `data-ht-open` while its list is open.
   *
   * @param {ConditionIndex} n Which condition.
   * @returns {Locator} The button.
   */
  #conditionButton(n: ConditionIndex): Locator {
    return this.#conditionRow(n).locator('.htUISelect .ht-select');
  }

  /**
   * The open condition list. Both lists stay in the DOM while closed, and the one opened last moves
   * to the end of its container, so their order says nothing: which select the open list belongs to
   * is read from the select (`#isConditionListOpen()`). One list is open at a time.
   *
   * @returns {Locator} The open list.
   */
  #openConditionList(): Locator {
    return this.scope.locator('.htFiltersConditionsMenu[data-ht-open]');
  }

  /**
   * Checks if the list of a condition select is open.
   *
   * @param {ConditionIndex} n Which condition.
   * @returns {Promise<boolean>}
   */
  async #isConditionListOpen(n: ConditionIndex): Promise<boolean> {
    // A count, not an attribute read: the second select is not drawn until the first has a condition.
    return (await this.#conditionRow(n).locator('.htUISelect .ht-select[data-ht-open]').count()) > 0;
  }

  /**
   * The caption of a condition select: the name of the chosen condition.
   *
   * @param {ConditionIndex} n Which condition.
   * @returns {Locator} The caption.
   */
  #conditionSelect(n: ConditionIndex): Locator {
    return this.#conditionRow(n).locator('.ht-select__value');
  }

  /**
   * Opens a condition select, unless its list is open already, and reads the conditions it offers.
   * The list stays open, so the next step can pick one (`chooseCondition()`) or close it with a key
   * the spec presses. Calling it again reads the open list, so it can be polled.
   *
   * @param {ConditionIndex} n Which condition.
   * @returns {Promise<string[]>} The condition labels, top to bottom.
   */
  async conditionOptions(n: ConditionIndex): Promise<string[]> {
    if (!(await this.#isConditionListOpen(n))) {
      await this.#openConditions(n);
    }

    return (await this.#openConditionList().locator('li').allInnerTexts()).map(label => label.trim());
  }

  /**
   * Picks a condition in a condition select, and waits for its list to close. It throws when the
   * other condition's list is open: that list can cover this select, so the spec closes it first.
   *
   * @param {ConditionIndex} n Which condition.
   * @param {string} label The condition's visible label, e.g. `Contains`.
   */
  async chooseCondition(n: ConditionIndex, label: string): Promise<void> {
    if (!(await this.#isConditionListOpen(n))) {
      await this.#openConditions(n);
    }

    await this.#openConditionList().locator('li')
      .filter({ hasText: new RegExp(`^${escapeLabel(label)}$`) }).click();
    await this.expectConditionListClosed(n);
    await expect(this.#conditionSelect(n)).toHaveText(label);
  }

  /**
   * Waits for the list of a condition select to be closed.
   *
   * @param {ConditionIndex} n Which condition.
   */
  async expectConditionListClosed(n: ConditionIndex): Promise<void> {
    await expect(this.#conditionButton(n)).not.toHaveAttribute('data-ht-open');
  }

  /**
   * Waits for a condition select to show this condition as chosen.
   *
   * @param {ConditionIndex} n Which condition.
   * @param {string} label The condition's visible label, e.g. `None`.
   */
  async expectCondition(n: ConditionIndex, label: string): Promise<void> {
    await expect(this.#conditionSelect(n)).toHaveText(label);
  }

  /**
   * Opens the list of a condition select. It throws when the other condition's list is open.
   *
   * @param {ConditionIndex} n Which condition.
   */
  async #openConditions(n: ConditionIndex): Promise<void> {
    const other: ConditionIndex = n === 1 ? 2 : 1;

    if (await this.#isConditionListOpen(other)) {
      throw new Error(`The list of condition ${other} is open, and it can cover the select of condition ${n}. ` +
        'Close it in the spec first (Escape).');
    }

    await this.#conditionButton(n).click();
    await expect(this.#conditionButton(n)).toHaveAttribute('data-ht-open');
    await expect(this.#openConditionList()).toBeVisible();
  }

  /**
   * One input of a condition. A condition with two arguments (`Between`) has two.
   *
   * @param {ConditionIndex} n Which condition.
   * @param {number} i Which input of the condition.
   * @returns {Locator} The input.
   */
  conditionInput(n: ConditionIndex, i = 0): Locator {
    return this.#conditionRow(n).locator('.htUIInput input').nth(i);
  }

  /**
   * Types the argument of a condition, replacing what the input held.
   *
   * @param {ConditionIndex} n Which condition.
   * @param {string} value The argument.
   * @param {number} i Which input of the condition.
   */
  async fillCondition(n: ConditionIndex, value: string, i = 0): Promise<void> {
    const input = this.conditionInput(n, i);

    await expect(input).toBeVisible();
    await input.fill(value);
  }

  /**
   * The operator that combines the two conditions.
   *
   * @returns {Promise<FilterOperator>} The checked operator.
   */
  async operator(): Promise<FilterOperator> {
    return await this.#panel
      .locator('.htFiltersMenuOperators input[type="radio"]:checked')
      .getAttribute('value') as FilterOperator;
  }

  /**
   * Checks one operator. The operators are shown once the first condition is chosen.
   *
   * @param {FilterOperator} operator The operator to check.
   */
  async setOperator(operator: FilterOperator): Promise<void> {
    const operators = this.#panel.locator('.htFiltersMenuOperators');
    const radio = operators.locator(`input[type="radio"][value="${operator}"]`);

    // The label of the shared radio (`label.ht-radio`) holds its input.
    await operators.locator(`label:has(> input[type="radio"][value="${operator}"])`).click();
    await expect(radio).toBeChecked();
  }

  /**
   * Types a term into the value list's search box, which narrows the list to the values that hold it.
   *
   * @param {string} text The term. An empty string clears the box.
   */
  async searchValues(text: string): Promise<void> {
    await this.#valueSearch.fill(text);
  }

  /**
   * The labels of the value list's rows that are drawn, top to bottom. The list is virtualized: it
   * draws the rows that fit in its box and a few more, so a long list has values this does not return.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async valueLabels(): Promise<string[]> {
    const labels = await this.#valueRows.locator('label').allInnerTexts();

    return labels.map(label => label.trim());
  }

  /**
   * The checkbox of one drawn value.
   *
   * @param {string} label The value's visible label.
   * @returns {Locator} The checkbox.
   */
  #valueCheckbox(label: string): Locator {
    return this.#valueRows
      .filter({ hasText: new RegExp(`^\\s*${escapeLabel(label)}\\s*$`) })
      .locator('input[type="checkbox"]');
  }

  /**
   * Whether a drawn value is checked.
   *
   * @param {string} label The value's visible label.
   * @returns {Promise<boolean>} `true` when checked.
   */
  async isValueChecked(label: string): Promise<boolean> {
    return this.#valueCheckbox(label).isChecked();
  }

  /**
   * Waits for a drawn value to be checked, or unchecked.
   *
   * @param {string} label The value's visible label.
   * @param {boolean} checked The state to wait for.
   */
  async expectValueChecked(label: string, checked: boolean): Promise<void> {
    await expect(this.#valueCheckbox(label)).toBeChecked({ checked });
  }

  /**
   * Checks a checked value off, or an unchecked one on, and waits for the new state.
   *
   * @param {string} label The value's visible label.
   */
  async toggleValue(label: string): Promise<void> {
    const checkbox = this.#valueCheckbox(label);
    const wasChecked = await checkbox.isChecked();

    await checkbox.click();

    if (wasChecked) {
      await expect(checkbox).not.toBeChecked();
    } else {
      await expect(checkbox).toBeChecked();
    }
  }

  /**
   * Checks every value with the "Select all" link.
   */
  async selectAllValues(): Promise<void> {
    await this.#panel.locator('.htUIMultipleSelect .htUISelectAll button').click();
  }

  /**
   * Unchecks every value with the "Clear" link.
   */
  async clearValues(): Promise<void> {
    await this.#panel.locator('.htUIMultipleSelect .htUIClearAll button').click();
  }

  /**
   * Applies the filter with the OK button, and waits for the column menu to close.
   */
  async ok(): Promise<void> {
    await this.#okButton.click();
    await this.expectClosed();
  }

  /**
   * Leaves the filter as it was with the Cancel button, and waits for the column menu to close.
   */
  async cancel(): Promise<void> {
    await this.#cancelButton.click();
    await this.expectClosed();
  }
}
