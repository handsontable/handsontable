import Handsontable from 'handsontable/base';
import { AutoColumnSize, DropdownMenu, HiddenRows, registerPlugin } from 'handsontable/plugins';
import { registerLanguageDictionary, plPL } from 'handsontable/i18n';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerLanguageDictionary(plPL);

describe('DropdownMenu: sections', () => {
  let container;
  let hot;

  /**
   * Builds a grid with the column menu.
   *
   * @param {object} [settings] Extra settings.
   * @returns {object} The Handsontable instance.
   */
  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['A1', 'B1', 'C1'], ['A2', 'B2', 'C2']],
      colHeaders: true,
      ...settings,
    });

    return hot;
  }

  /**
   * Opens the column menu of a column and returns the menu instance.
   *
   * @param {number} [column=0] The visual column.
   * @returns {object} The opened menu.
   */
  function openMenu(column = 0) {
    const plugin = hot.getPlugin('dropdownMenu');

    hot.selectColumns(column);
    plugin.open({ top: 0, left: 0 });

    return plugin.menu;
  }

  /**
   * Builds a section that draws one labeled input.
   *
   * @param {string} key The section key.
   * @param {object} [extra] Extra section options.
   * @returns {object} The section.
   */
  function inputSection(key, extra = {}) {
    return {
      key,
      title: `Title of ${key}`,
      render(element) {
        const label = element.ownerDocument.createElement('label');
        const input = element.ownerDocument.createElement('input');

        label.append(`Field of ${key}`, input);
        element.append(label);
      },
      ...extra,
    };
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (hot) {
      hot.destroy();
      hot = null;
    }

    container.remove();
  });

  it('should draw no panel and keep the menu as it was when no section is declared', () => {
    createGrid({ dropdownMenu: true });

    const menu = openMenu();

    expect(menu.container.querySelector('.ht-menu-sections')).toBeNull();
    expect(menu.hotMenu.rootElement).toBe(menu.container);
    expect(menu.container.getAttribute('role')).toBe('menu');
    expect(menu.hotMenu.rootElement.getAttribute('aria-label')).toBe('Column menu');
  });

  it('should draw each section as a fieldset with a legend after the menu grid, in the declared order', () => {
    createGrid({
      dropdownMenu: { items: ['col_left', 'col_right'], sections: [inputSection('first'), inputSection('second')] },
    });

    const menu = openMenu();
    const panel = menu.container.querySelector('.ht-menu-sections');
    const fieldsets = panel.querySelectorAll(':scope > fieldset.ht-menu-section');

    expect(panel.parentElement).toBe(menu.container);
    expect(menu.container.querySelector(':scope > .ht_master').contains(panel)).toBe(false);
    expect(Array.from(fieldsets).map(fieldset => fieldset.dataset.key)).toEqual(['first', 'second']);
    expect(fieldsets[0].querySelector(':scope > legend').textContent).toBe('Title of first');
    expect(fieldsets[0].querySelector('input')).not.toBeNull();
  });

  it('should hand render() the visual column, the instance and a close() that closes the menu', () => {
    const render = jest.fn();

    createGrid({ dropdownMenu: { items: ['col_left'], sections: [{ key: 'probe', title: 'Probe', render }] } });

    const menu = openMenu(2);
    const [element, context] = render.mock.calls[render.mock.calls.length - 1];

    expect(element.dataset.key).toBe('probe');
    expect(context.hot).toBe(hot);
    expect(context.column).toBe(2);

    context.close();

    expect(menu.isClosed()).toBe(true);
  });

  it('should leave out a section whose hidden() answers true for the column', () => {
    createGrid({
      dropdownMenu: {
        items: ['col_left'],
        sections: [inputSection('always'), inputSection('notFirst', { hidden: column => column === 0 })],
      },
    });

    let keys = Array.from(openMenu(0).container.querySelectorAll('.ht-menu-section')).map(el => el.dataset.key);

    expect(keys).toEqual(['always']);

    hot.getPlugin('dropdownMenu').close();
    keys = Array.from(openMenu(1).container.querySelectorAll('.ht-menu-section')).map(el => el.dataset.key);

    expect(keys).toEqual(['always', 'notFirst']);
  });

  it('should read a function title on each open', () => {
    let title = 'First';

    createGrid({ dropdownMenu: { items: ['col_left'], sections: [inputSection('probe', { title: () => title })] } });

    expect(openMenu().container.querySelector('legend').textContent).toBe('First');

    hot.getPlugin('dropdownMenu').close();
    title = 'Second';

    expect(openMenu().container.querySelector('legend').textContent).toBe('Second');
  });

  it('should run the function render() returned when the menu closes, and remove the panel', () => {
    const cleanup = jest.fn();

    createGrid({
      dropdownMenu: { items: ['col_left'], sections: [{ key: 'probe', title: 'Probe', render: () => cleanup }] },
    });

    const menu = openMenu();

    expect(cleanup).not.toHaveBeenCalled();

    hot.getPlugin('dropdownMenu').close();

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(menu.container.querySelector('.ht-menu-sections')).toBeNull();
  });

  it('should name the popup as a group and the items as the column actions while a section shows', () => {
    createGrid({ dropdownMenu: { items: ['col_left'], sections: [inputSection('probe')] } });

    const menu = openMenu();

    expect(menu.container.getAttribute('role')).toBe('group');
    expect(menu.container.getAttribute('aria-label')).toBe('Column menu');

    const items = menu.container.querySelector(':scope > .ht_master');

    expect(items.getAttribute('role')).toBe('menu');
    expect(items.getAttribute('aria-label')).toBe('Column actions');
    expect(items.querySelector('.ht-menu-sections')).toBeNull();
  });

  it('should take both names from the language', () => {
    createGrid({ language: 'pl-PL', dropdownMenu: { items: ['col_left'], sections: [inputSection('probe')] } });

    const menu = openMenu();

    expect(menu.container.getAttribute('aria-label')).toBe(plPL['DropdownMenu:label']);
    expect(menu.container.querySelector(':scope > .ht_master').getAttribute('aria-label'))
      .toBe(plPL['DropdownMenu:itemsLabel']);
  });

  it('should build the menu on the container again, as a named menu, when the next open shows no section', () => {
    createGrid({
      dropdownMenu: { items: ['col_left'], sections: [inputSection('notFirst', { hidden: column => column === 0 })] },
    });

    expect(openMenu(1).container.getAttribute('role')).toBe('group');

    hot.getPlugin('dropdownMenu').close();
    const menu = openMenu(0);

    expect(menu.container.getAttribute('role')).toBe('menu');
    expect(menu.container.getAttribute('aria-label')).toBe('Column menu');
    expect(menu.container.querySelector(':scope > .ht_master').hasAttribute('role')).toBe(false);
  });

  it('should write no role and no name with ariaTags off, and keep the legend', () => {
    createGrid({ ariaTags: false, dropdownMenu: { items: ['col_left'], sections: [inputSection('probe')] } });

    const menu = openMenu();

    expect(menu.container.hasAttribute('role')).toBe(false);
    expect(menu.container.hasAttribute('aria-label')).toBe(false);
    expect(menu.container.querySelector('legend').textContent).toBe('Title of probe');
  });

  it('should show the sections alone, with no menu grid in the tree, when no item is listed', () => {
    createGrid({ dropdownMenu: { items: [], sections: [inputSection('probe')] } });

    const menu = openMenu();

    expect(menu.isOpened()).toBe(true);
    expect(menu.container.querySelector('.ht-menu-section')).not.toBeNull();
    const items = menu.container.querySelector(':scope > .ht_master');

    expect(items.hidden).toBe(true);
    expect(items.hasAttribute('role')).toBe(false);
    expect(menu.container.getAttribute('role')).toBe('group');
  });

  it('should close the menu it opened when a render() throws, and let the error through', () => {
    createGrid({
      dropdownMenu: {
        items: ['col_left'],
        sections: [{ key: 'broken', title: 'Broken', render() { throw new Error('render failed'); } }],
      },
    });

    const plugin = hot.getPlugin('dropdownMenu');

    hot.selectColumns(0);

    expect(() => plugin.open({ top: 0, left: 0 })).toThrowError('render failed');
    expect(plugin.menu.isClosed()).toBe(true);
    expect(plugin.menu.container.querySelector('.ht-menu-sections')).toBeNull();
  });

  it('should reject a section with no key or no render function', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({ dropdownMenu: { items: ['col_left'], sections: [{ title: 'No key', render() {} }, { key: 'x' }] } });

    const menu = openMenu();

    expect(menu.container.querySelector('.ht-menu-sections')).toBeNull();
    expect(warn).toHaveBeenCalled();
  });
});
