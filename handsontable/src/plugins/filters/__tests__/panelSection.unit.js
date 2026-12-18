import Handsontable from 'handsontable/base';
import { registerPlugin, Filters } from 'handsontable/plugins';
import {
  registerCellType, CheckboxCellType, DropdownCellType, NumericCellType, TextCellType,
} from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(CheckboxCellType);
registerCellType(DropdownCellType);
registerCellType(NumericCellType);
registerCellType(TextCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(Filters);

/**
 * The Filters panel is a section of the column menu: a `fieldset` beside the menu's items, never rows of the
 * menu. The `filters` option picks its parts (`panel`) and the number of conditions (`conditions`), for the grid
 * and per column, and the `dropdownMenu` list places it with the `'filters'` key.
 */
describe('Filters: the panel as a section of the column menu', () => {
  const PARTS = {
    condition: 'ht-filters-panel__condition',
    operators: 'ht-filters-panel__operators',
    value: 'ht-filters-panel__values',
    buttons: 'ht-filters-panel__actions',
  };

  let container;
  let hot;
  let warnSpy;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
    warnSpy.mockRestore();
  });

  /**
   * Builds a three-column grid with Filters and the column menu.
   *
   * @param {object} [overrides] Settings merged over the defaults.
   * @returns {object} The Handsontable instance.
   */
  function buildGrid(overrides = {}) {
    hot = new Handsontable(container, {
      data: [
        ['Apple', 10, 'Red'],
        ['Banana', 20, 'Green'],
      ],
      colHeaders: ['Fruit', 'Amount', 'Color'],
      dropdownMenu: true,
      filters: true,
      licenseKey: TEST_LICENSE_KEY,
      ...overrides,
    });

    return hot;
  }

  /**
   * Opens the column menu of a column and returns its container.
   *
   * @param {number} [column=0] The visual column.
   * @returns {HTMLElement} The menu's container.
   */
  function openMenu(column = 0) {
    const plugin = hot.getPlugin('dropdownMenu');

    hot.selectColumns(column);
    plugin.open({ top: 0, left: 0 });

    return plugin.menu.container;
  }

  /**
   * Reads the parts the panel of the open menu draws, in document order, by the name of their class. A hidden
   * part is not in the document.
   *
   * @param {HTMLElement} menu The menu's container.
   * @returns {string[]}
   */
  function drawnParts(menu) {
    const section = menu.querySelector('.ht-filters-panel');

    if (!section) {
      return [];
    }

    return Array.from(section.children)
      .filter(element => element.tagName === 'DIV')
      .map(element => Object.keys(PARTS).find(key => element.classList.contains(PARTS[key])));
  }

  /**
   * Reads the messages logged with `console.warn`.
   *
   * @returns {string[]}
   */
  function warnings() {
    return warnSpy.mock.calls.map(([message]) => String(message));
  }

  it('should draw the whole panel as one named section, outside the element with the menu role', () => {
    buildGrid();

    const menu = openMenu();
    const section = menu.querySelector('fieldset.ht-menu__section.ht-filters-panel');

    expect(section).not.toBeNull();
    expect(section.dataset.key).toBe('filters');
    expect(section.querySelector('legend').textContent).toBe('Filters');
    expect(drawnParts(menu))
      .toEqual(['condition', 'value', 'buttons']);
    expect(menu.querySelectorAll('[role="menu"] input, [role="menu"] button, [role="menu"] select').length)
      .toBe(0);
    expect(section.closest('[role="menu"]')).toBeNull();
  });

  it('should give every part its BEM name and keep the 19.x name beside it', () => {
    // The 19.x names are legacy names, kept for good: a stylesheet that reads them keeps working.
    buildGrid({ filters: { conditions: 2 } });

    const menu = openMenu();
    const pairs = [
      ['ht-filters-panel__condition', 'htFiltersMenuCondition'],
      ['ht-filters-panel__label', 'htFiltersMenuLabel'],
      ['ht-filters-panel__select', 'htUISelect'],
      ['ht-filters-panel__input', 'htUIInput'],
      ['ht-filters-panel__input-icon', 'htUIInputIcon'],
      ['ht-filters-panel__values', 'htFiltersMenuValue'],
      ['ht-filters-panel__value-filter', 'htUIMultipleSelect'],
      ['ht-filters-panel__search', 'htUIMultipleSelectSearch'],
      ['ht-filters-panel__selection', 'htUISelectionControls'],
      ['ht-filters-panel__select-all', 'htUISelectAll'],
      ['ht-filters-panel__select-none', 'htUIClearAll'],
      ['ht-filters-panel__actions', 'htFiltersMenuActionBar'],
      ['ht-filters-panel__button', 'htUIButton'],
      ['ht-filters-panel__button--ok', 'htUIButtonOK'],
      ['ht-filters-panel__button--cancel', 'htUIButtonCancel'],
    ];

    // A button is the shared button itself: it carries no `__input` name and not the 19.x `htUIInput`, whose text
    // field rules would reach it.
    expect(menu.querySelectorAll('.ht-filters-panel__button.ht-filters-panel__input').length).toBe(0);
    expect(menu.querySelectorAll('.ht-filters-panel__button.htUIInput').length).toBe(0);
    expect(menu.querySelectorAll('.ht-filters-panel__button').length).toBe(2);
    expect([...menu.querySelectorAll('.ht-filters-panel__button')].every(button => button.tagName === 'BUTTON'))
      .toBe(true);

    pairs.forEach(([name, legacy]) => {
      const elements = [...menu.querySelectorAll(`.${name}`)];

      expect({ name, drawn: elements.length > 0 }).toEqual({ name, drawn: true });
      expect({ name, legacy: elements.every(element => element.classList.contains(legacy)) })
        .toEqual({ name, legacy: true });
    });
  });

  it('should add no Filters item to the items of the menu', () => {
    buildGrid();
    openMenu();

    const keys = hot.getPlugin('dropdownMenu').menu.menuItems.map(item => String(item.key));

    expect(keys.filter(key => key.startsWith('filter'))).toEqual([]);
  });

  it('should draw the parts the `panel` setting lists, in its order', () => {
    buildGrid({ filters: { panel: ['buttons', 'byValue'] } });

    expect(drawnParts(openMenu())).toEqual(['buttons', 'value']);
  });

  it('should draw one condition, with no operators, when `conditions` is 1', () => {
    buildGrid({ filters: { panel: ['byCondition', 'buttons'], conditions: 1 } });

    expect(drawnParts(openMenu())).toEqual(['condition', 'buttons']);
  });

  it('should read `panel` and `conditions` of a column before the grid-level ones', () => {
    buildGrid({
      filters: { panel: ['byCondition', 'buttons'], conditions: 1 },
      columns: [{}, { filters: { panel: ['byValue', 'buttons'] } }, { filters: { conditions: 2 } }],
    });

    expect(drawnParts(openMenu(0))).toEqual(['condition', 'buttons']);
    hot.getPlugin('dropdownMenu').close();
    expect(drawnParts(openMenu(1))).toEqual(['value', 'buttons']);
    hot.getPlugin('dropdownMenu').close();
    expect(drawnParts(openMenu(2)))
      .toEqual(['condition', 'buttons']);
  });

  it('should fall back to the grid-level value and warn when a column sets an invalid `panel`', () => {
    buildGrid({
      filters: { panel: ['byValue', 'buttons'] },
      columns: [{ filters: { panel: ['byColor'] } }, {}, {}],
    });

    expect(drawnParts(openMenu(0))).toEqual(['value', 'buttons']);
    expect(warnings().some(message => message.includes('`filters.panel` or `filters.conditions`'))).toBe(true);
  });

  it('should draw no section for a column with `filters: false`, and keep its menu items', () => {
    buildGrid({ columns: [{ filters: false }, {}, {}] });

    const menu = openMenu(0);

    expect(menu.querySelector('.ht-filters-panel')).toBeNull();
    expect(menu.querySelector('.ht-menu__sections')).toBeNull();
    expect(hot.getPlugin('dropdownMenu').menu.menuItems.length).toBeGreaterThan(0);
  });

  it('should place the panel where the `dropdownMenu` list names the `filters` key', () => {
    buildGrid({ dropdownMenu: ['col_left', 'filters'] });

    const menu = openMenu();

    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key)).toEqual(['col_left']);
    expect(drawnParts(menu))
      .toEqual(['condition', 'value', 'buttons']);
    expect(warnings()).toEqual([]);
  });

  it('should not warn about the order when the panel is listed after a section of the application', () => {
    // The column menu builds its list once while it is enabled, before Filters is: the `filters` key names no
    // section yet there, and must not be read as an item that follows a section.
    buildGrid({
      dropdownMenu: ['col_left', { key: 'note', title: 'Note', render() {} }, 'filters'],
    });

    const menu = openMenu();

    expect(Array.from(menu.querySelectorAll('.ht-menu__section')).map(section => section.dataset.key))
      .toEqual(['note', 'filters']);
    expect(warnings()).toEqual([]);
  });

  it('should show no panel when the `dropdownMenu` list leaves the `filters` key out', () => {
    buildGrid({ dropdownMenu: ['col_left', 'col_right'] });

    expect(openMenu().querySelector('.ht-filters-panel')).toBeNull();
  });

  it('should show the panel for the `filters` key of the object form of `items`', () => {
    buildGrid({ dropdownMenu: { items: { col_left: {}, filters: {} } } });

    const menu = openMenu();

    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key)).toEqual(['col_left']);
    expect(menu.querySelector('.ht-filters-panel')).not.toBeNull();
  });

  it('should warn once when a section key of the object form stores the name of another item', () => {
    buildGrid({ dropdownMenu: { items: { filters: 'col_left', filter_by_value: 'col_right', col_left: 'filters' } } });

    openMenu();
    openMenu();

    const dropped = warnSpy.mock.calls.map(([message]) => String(message))
      .filter(message => message.includes('is not drawn'));

    expect(dropped.length).toBe(2);
    expect(dropped[0]).toContain('"filters" key');
    expect(dropped[0]).toContain('"col_left" item');
    expect(dropped[1]).toContain('"filter_by_value" key');
    expect(dropped[1]).toContain('"col_right" item');
  });

  it('should reject an operator index outside the two operators and keep the checked one', () => {
    buildGrid();

    openMenu();

    const operators = hot.getPlugin('filters').components.get('filter_operators');

    operators.setChecked(1);

    const before = operators.getActiveOperationId();

    expect(() => operators.setChecked(-1)).toThrow('Radio button with index -1 doesn\'t exist.');
    expect(() => operators.setChecked(2)).toThrow('Radio button with index 2 doesn\'t exist.');
    expect(operators.getActiveOperationId()).toBe(before);
  });

  it('should not report the `filters` key as unknown for a column that shows no panel', () => {
    buildGrid({ dropdownMenu: ['col_left', 'filters'], columns: [{ filters: false }, {}, {}] });

    const menu = openMenu(0);

    expect(menu.querySelector('.ht-filters-panel')).toBeNull();
    expect(warnings()).toEqual([]);
  });

  it('should warn once, naming the removing version and the new options, when the list holds a deprecated key', () => {
    buildGrid({ dropdownMenu: ['col_left', 'filter_by_condition', 'filter_action_bar'] });

    const deprecatedKeyWarnings = warnings().filter(message => message.includes('is deprecated'));

    expect(deprecatedKeyWarnings.length).toBe(1);
    expect(deprecatedKeyWarnings[0]).toContain('will be removed in 21.0');
    expect(deprecatedKeyWarnings[0]).toContain('`filters.panel`');

    openMenu();

    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key)).toEqual(['col_left']);
    // One warning in all: the menu adds none of its own about a key it does not know.
    expect(warnings().length).toBe(1);
  });

  it('should keep a 19.x list of the deprecated keys working: the keys place the panel and pick its parts', () => {
    buildGrid({ dropdownMenu: ['col_left', '---------', 'filter_by_condition', 'filter_action_bar'] });

    expect(drawnParts(openMenu())).toEqual(['condition', 'buttons']);
  });

  it('should draw the parts the deprecated keys name, in the order of their first key', () => {
    buildGrid({ dropdownMenu: ['filter_by_value', 'filter_by_condition', 'filter_action_bar'] });

    expect(drawnParts(openMenu())).toEqual(['value', 'condition', 'buttons']);
  });

  it('should offer the second condition when the deprecated list names `filter_by_condition2`', () => {
    buildGrid({
      dropdownMenu: ['col_left', '---------', 'filter_by_condition', 'filter_operators', 'filter_by_condition2',
        'filter_by_value', 'filter_action_bar'],
    });
    hot.getPlugin('filters').addCondition(0, 'contains', ['a']);
    hot.getPlugin('filters').filter();

    expect(drawnParts(openMenu(0))).toEqual(['condition', 'operators', 'condition', 'value', 'buttons']);
  });

  it('should offer one condition when the deprecated list names `filter_by_condition` alone', () => {
    buildGrid({ dropdownMenu: ['filter_by_condition', 'filter_action_bar'] });
    hot.getPlugin('filters').addCondition(0, 'contains', ['a']);
    hot.getPlugin('filters').filter();

    expect(drawnParts(openMenu(0))).toEqual(['condition', 'buttons']);
  });

  it('should not warn about the order for a separator listed between deprecated keys', () => {
    buildGrid({ dropdownMenu: ['col_left', 'filter_by_condition', '---------', 'filter_by_value'] });
    openMenu();

    expect(warnings().filter(message => message.includes('stands before a menu item'))).toEqual([]);
  });

  it('should read the grid-level `panel` and `conditions` over the parts the deprecated keys pick', () => {
    buildGrid({
      dropdownMenu: ['filter_by_condition', 'filter_by_value', 'filter_action_bar'],
      filters: { panel: ['byValue'] },
    });

    expect(drawnParts(openMenu())).toEqual(['value']);
  });

  it('should keep a grid-level `conditions` over the deprecated keys after an update that leaves it out', () => {
    buildGrid({
      dropdownMenu: ['filter_by_condition', 'filter_operators', 'filter_by_condition2', 'filter_action_bar'],
    });
    hot.updateSettings({ filters: { conditions: 1 } });
    hot.updateSettings({ filters: { searchMode: 'apply' } });
    hot.getPlugin('filters').addCondition(0, 'contains', ['a']);
    hot.getPlugin('filters').filter();

    expect(drawnParts(openMenu(0))).toEqual(['condition', 'buttons']);
  });

  it('should let the deprecated keys pick the conditions again after `conditions` is reset to `undefined`', () => {
    buildGrid({
      dropdownMenu: ['filter_by_condition', 'filter_operators', 'filter_by_condition2', 'filter_action_bar'],
      filters: { conditions: 1 },
    });
    hot.updateSettings({ filters: { conditions: undefined } });
    hot.updateSettings({ filters: { searchMode: 'apply' } });
    hot.getPlugin('filters').addCondition(0, 'contains', ['a']);
    hot.getPlugin('filters').filter();

    expect(drawnParts(openMenu(0))).toEqual(['condition', 'operators', 'condition', 'buttons']);
  });

  /**
   * Filters column 0 with `contains a OR contains b` through the API, opens its menu, changes the first condition's
   * value to `x`, and presses **OK**.
   *
   * @returns {object[]} The conditions of column 0 after the submit, as `{ name, args }`.
   */
  function editFirstConditionAndSubmit() {
    const plugin = hot.getPlugin('filters');

    plugin.addCondition(0, 'contains', ['a'], 'disjunction');
    plugin.addCondition(0, 'contains', ['b'], 'disjunction');
    plugin.filter();

    const menu = openMenu(0);
    const condition = plugin.components.get('filter_by_condition');

    condition.setState({ ...condition.getState(), args: ['x'] });
    menu.querySelector('.htUIButtonOK').click();

    return (plugin.exportConditions().find(({ column }) => column === 0)?.conditions ?? [])
      .map(({ name, args }) => ({ name, args }));
  }

  /**
   * Reads the conditions and the operation the column holds.
   *
   * @param {number} column The visual column.
   * @returns {object}
   */
  function columnConditions(column) {
    const entry = hot.getPlugin('filters').exportConditions().find(item => item.column === column);

    return {
      operation: entry?.operation,
      conditions: (entry?.conditions ?? []).map(({ name, args }) => ({ name, args })),
    };
  }

  it('should keep a second condition the panel does not draw, joined with AND, with `conditions: 1`', () => {
    buildGrid({ filters: { conditions: 1 } });

    expect(editFirstConditionAndSubmit()).toEqual([
      { name: 'contains', args: ['x'] },
      { name: 'contains', args: ['b'] },
    ]);
    expect(columnConditions(0).operation).toBe('conjunction');
  });

  it('should keep a condition set through the API when a values-only panel is confirmed with no edit', () => {
    buildGrid({ filters: { panel: ['byValue', 'buttons'] } });

    const plugin = hot.getPlugin('filters');

    plugin.addCondition(1, 'gt', [15]);
    plugin.filter();

    openMenu(1).querySelector('.htUIButtonOK').click();

    expect(columnConditions(1).conditions).toEqual([{ name: 'gt', args: [15] }]);
    expect(hot.getDataAtCol(1)).toEqual([20]);
  });

  it('should keep a by-value condition set through the API when a panel without `byValue` is confirmed', () => {
    buildGrid({ filters: { panel: ['byCondition', 'buttons'] } });

    const plugin = hot.getPlugin('filters');

    plugin.addCondition(0, 'contains', ['a']);
    plugin.addCondition(0, 'by_value', [['Apple', 'Banana']]);
    plugin.filter();

    openMenu(0).querySelector('.htUIButtonOK').click();

    expect(columnConditions(0)).toEqual({
      operation: 'conjunction',
      conditions: [
        { name: 'contains', args: ['a'] },
        { name: 'by_value', args: [['Apple', 'Banana']] },
      ],
    });
  });

  it('should submit both drawn conditions with `conditions: 2`', () => {
    buildGrid();

    expect(editFirstConditionAndSubmit()).toEqual([
      { name: 'contains', args: ['x'] },
      { name: 'contains', args: ['b'] },
    ]);
  });

  it('should keep the deprecated keys of the object form of `items` working', () => {
    buildGrid({ dropdownMenu: { items: { col_left: {}, filter_by_value: {} } } });

    expect(warnings().filter(message => message.includes('is deprecated')).length).toBe(1);

    const menu = openMenu();

    // The key draws no row of its own: it places the panel.
    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key)).toEqual(['col_left']);
    expect(drawnParts(menu)).toEqual(['value']);
    expect(warnings().length).toBe(1);
  });

  it('should not read an object entry with a deprecated `key` as that key', () => {
    buildGrid({ dropdownMenu: ['col_left', { key: 'filter_by_value', name: 'My item' }] });

    const menu = openMenu();

    expect(warnings().filter(message => message.includes('is deprecated'))).toEqual([]);
    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key))
      .toEqual(['col_left', 'filter_by_value']);
    expect(menu.querySelector('.ht-filters-panel')).toBeNull();
  });

  it('should report a deprecated key of a list given as a function as a key that names no item', () => {
    buildGrid({ dropdownMenu: () => ['col_left', 'filter_by_value'] });
    openMenu();

    expect(warnings().some(message => message.includes('filter_by_value'))).toBe(true);
  });

  it('should hand the default-options hook no entry for the deprecated keys', () => {
    const keys = [];

    buildGrid({
      afterDropdownMenuDefaultOptions(options) {
        options.items.forEach(item => keys.push(item.key));
        // A 19.x listener that hid a part of the panel finds no item to change, and throws nothing.
        options.items.filter(item => item.key === 'filter_by_value').forEach((item) => {
          item.hidden = function() {
            return this.getSelectedRangeLast().to.col > 0;
          };
        });
      },
    });

    expect(() => openMenu(1)).not.toThrow();
    expect(keys.filter(key => /^filter_/.test(String(key)))).toEqual([]);
  });

  it('should call the `hidden` function of a plugin section with the grid as `this`', () => {
    const contexts = [];

    buildGrid({
      afterDropdownMenuDefaultOptions(options) {
        const section = options.items.find(item => item.key === 'filters');
        const hidden = section.hidden;

        section.hidden = function() {
          contexts.push(this);

          return hidden();
        };
      },
    });
    openMenu();

    expect(contexts.length).toBeGreaterThan(0);
    expect(contexts.every(context => context === hot)).toBe(true);
  });

  it('should draw the panel once when the list names the `filters` key twice', () => {
    buildGrid({ dropdownMenu: ['col_left', 'filters', 'filters'] });

    const menu = openMenu();

    expect(menu.querySelectorAll('.ht-filters-panel').length).toBe(1);
    expect(drawnParts(menu)).toEqual(['condition', 'value', 'buttons']);
    expect(menu.querySelector('.ht-filters-panel legend').textContent).toBe('Filters');
  });

  it('should warn when an item of the object form of `items` is stored under the `filters` key', () => {
    buildGrid({ dropdownMenu: { items: { col_left: {}, filters: { name: 'My item', callback() {} } } } });
    openMenu();

    expect(warnings().filter(message => message.includes('places a section')).length).toBe(1);
  });

  it('should warn once per key when an item with its own properties is stored under a deprecated key', () => {
    buildGrid({
      dropdownMenu: {
        items: {
          col_left: {},
          filter_by_condition: {},
          filter_by_value: { hidden() { return this.getSelectedRangeLast().to.col > 0; } },
          filter_action_bar: { name: 'Apply' },
        },
      },
    });
    openMenu();
    openMenu(1);

    const ignored = warnings().filter(message => message.includes('are ignored'));

    expect(ignored.length).toBe(2);
    expect(ignored[0]).toContain('"filter_by_value"');
    expect(ignored[0]).toContain('"filters" section');
    expect(ignored[1]).toContain('"filter_action_bar"');
  });

  it('should keep an item pushed in the default-options hook with a `render` property and a `name` an item', () => {
    buildGrid({
      afterDropdownMenuDefaultOptions(options) {
        options.items.push({ key: 'my_item', name: 'My item', render: () => {} });
      },
    });
    openMenu();

    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key)).toContain('my_item');
    expect(warnings()).toEqual([]);
  });

  it('should show the operators and the second condition once a condition that takes them is chosen', () => {
    buildGrid();
    hot.getPlugin('filters').addCondition(0, 'contains', ['a']);
    hot.getPlugin('filters').filter();

    expect(drawnParts(openMenu(0))).toEqual(['condition', 'operators', 'condition', 'value', 'buttons']);
  });

  it('should take the panel out of the section when the menu closes, and draw it again on the next open', () => {
    buildGrid();

    const menu = openMenu();

    hot.getPlugin('dropdownMenu').close();

    expect(menu.querySelector('.htFiltersMenuCondition')).toBeNull();
    expect(hot.getPlugin('filters').components.get('filter_by_condition').panelElement).toBeNull();
    expect(drawnParts(openMenu()))
      .toEqual(['condition', 'value', 'buttons']);
  });

  it('should show the value of the condition select when a menu with no items focuses it on the first open', () => {
    buildGrid({ dropdownMenu: ['filters'] });

    const focusedTexts = [];
    const onFocusIn = (event) => {
      if (event.target.classList.contains('ht-select')) {
        focusedTexts.push(event.target.textContent);
      }
    };

    document.addEventListener('focusin', onFocusIn, true);
    openMenu();
    document.removeEventListener('focusin', onFocusIn, true);

    const select = hot.getPlugin('dropdownMenu').menu.container.querySelector('.htFiltersMenuCondition .ht-select');

    expect(document.activeElement).toBe(select);
    expect(focusedTexts).toEqual(['None']);
  });

  it('should leave the controls of the panel in the Tab order', () => {
    buildGrid();

    const section = openMenu().querySelector('.ht-filters-panel');
    const controls = Array.from(
      section.querySelectorAll('.htUISelect .ht-select, .htUIButton, .htUIClearAll'));

    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every(control => control.tabIndex === 0)).toBe(true);
  });

  it('should reset `panel` and `conditions` to their defaults on `undefined`, with no warning', () => {
    buildGrid({ filters: { panel: ['byValue'], conditions: 1 } });
    hot.updateSettings({ filters: { panel: undefined, conditions: undefined } });

    expect(drawnParts(openMenu())).toEqual(['condition', 'value', 'buttons']);
    expect(warnings()).toEqual([]);
  });

  it('should fall back to the grid-level value with no warning for a column `panel` or `conditions` of `undefined`', () => {
    buildGrid({
      filters: { panel: ['byValue', 'buttons'] },
      columns: [{ filters: { panel: undefined, conditions: undefined } }, {}, {}],
    });

    expect(drawnParts(openMenu(0))).toEqual(['value', 'buttons']);
    expect(warnings()).toEqual([]);
  });

  it('should reject an invalid grid-level `panel` or `conditions`', () => {
    const { SETTINGS_VALIDATORS } = Filters;

    expect(SETTINGS_VALIDATORS.panel(['byCondition', 'byValue', 'buttons'])).toBe(true);
    expect(SETTINGS_VALIDATORS.panel([])).toBe(true);
    expect(SETTINGS_VALIDATORS.panel(['byValue', 'byValue'])).toBe(false);
    expect(SETTINGS_VALIDATORS.panel(['filter_by_value'])).toBe(false);
    expect(SETTINGS_VALIDATORS.panel('byValue')).toBe(false);
    expect(SETTINGS_VALIDATORS.conditions(1)).toBe(true);
    expect(SETTINGS_VALIDATORS.conditions(2)).toBe(true);
    expect(SETTINGS_VALIDATORS.conditions(3)).toBe(false);
    expect(SETTINGS_VALIDATORS.conditions('2')).toBe(false);
    expect(SETTINGS_VALIDATORS.panel(undefined)).toBe(true);
    expect(SETTINGS_VALIDATORS.conditions(undefined)).toBe(true);
  });
});
