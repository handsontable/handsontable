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
    // The 19.x names are deprecated since 20.0 and removed in 21.0: a stylesheet that reads them keeps working
    // until then.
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
      // A button's wrapper keeps the 19.x input class and is no `__input`.
      ['ht-filters-panel__button', 'htUIInput'],
    ];

    expect(menu.querySelectorAll('.ht-filters-panel__button.ht-filters-panel__input').length).toBe(0);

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

  it('should not report the `filters` key as unknown for a column that shows no panel', () => {
    buildGrid({ dropdownMenu: ['col_left', 'filters'], columns: [{ filters: false }, {}, {}] });

    const menu = openMenu(0);

    expect(menu.querySelector('.ht-filters-panel')).toBeNull();
    expect(warnings()).toEqual([]);
  });

  it('should warn once, naming the new options, when the list holds a removed Filters key', () => {
    buildGrid({ dropdownMenu: ['col_left', 'filter_by_condition', 'filter_action_bar'] });

    const removedKeyWarnings = warnings().filter(message => message.includes('is no longer a menu item'));

    expect(removedKeyWarnings.length).toBe(1);
    expect(removedKeyWarnings[0]).toContain('`filters.panel`');

    const menu = openMenu();

    expect(menu.querySelector('.ht-filters-panel')).toBeNull();
    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key)).toEqual(['col_left']);
    // One warning in all: the menu adds none of its own about a key it does not know.
    expect(warnings().length).toBe(1);
  });

  it('should warn about a removed Filters key of the object form of `items`', () => {
    buildGrid({ dropdownMenu: { items: { col_left: {}, filter_by_value: {} } } });

    expect(warnings().filter(message => message.includes('is no longer a menu item')).length).toBe(1);

    openMenu();

    // The removed key draws no row of its own.
    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key)).toEqual(['col_left']);
    expect(warnings().length).toBe(1);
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
      section.querySelectorAll('.htUISelect .ht-select, .htUIButton input, .htUIClearAll button'));

    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every(control => control.tabIndex === 0)).toBe(true);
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
  });
});
