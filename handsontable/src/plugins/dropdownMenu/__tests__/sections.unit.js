import Handsontable from 'handsontable/base';
import {
  AutoColumnSize, DropdownMenu, HiddenColumns, HiddenRows, ManualColumnFreeze, registerPlugin,
} from 'handsontable/plugins';
import { registerLanguageDictionary, plPL } from 'handsontable/i18n';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenColumns);
registerPlugin(HiddenRows);
registerPlugin(ManualColumnFreeze);
registerLanguageDictionary(plPL);

describe('DropdownMenu: the list of items and sections', () => {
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

  /**
   * Reads the keys of the sections the open menu draws.
   *
   * @param {object} menu The opened menu.
   * @returns {string[]}
   */
  function sectionKeys(menu) {
    return Array.from(menu.container.querySelectorAll('.ht-menu-section')).map(element => element.dataset.key);
  }

  /**
   * Reads the texts of the items the open menu draws.
   *
   * @param {object} menu The opened menu.
   * @returns {string[]}
   */
  function itemTexts(menu) {
    return menu.hotMenu.getSourceData()
      .map(item => (typeof item.name === 'function' ? item.name.call(hot) : item.name));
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
    jest.restoreAllMocks();
  });

  it('should draw no panel and keep the menu as it was when the list holds no section', () => {
    createGrid({ dropdownMenu: true });

    const menu = openMenu();

    expect(menu.container.querySelector('.ht-menu-sections')).toBeNull();
    expect(menu.hotMenu.rootElement).toBe(menu.container);
    expect(menu.container.getAttribute('role')).toBe('menu');
    expect(menu.hotMenu.rootElement.getAttribute('aria-label')).toBe('Column menu');
  });

  it('should read an entry with a render function as a section, drawn after the menu grid in the listed order', () => {
    createGrid({ dropdownMenu: ['col_left', 'col_right', inputSection('first'), inputSection('second')] });

    const menu = openMenu();
    const panel = menu.container.querySelector('.ht-menu-sections');
    const fieldsets = panel.querySelectorAll(':scope > fieldset.ht-menu-section');

    expect(panel.parentElement).toBe(menu.container);
    expect(menu.container.querySelector(':scope > .ht_master').contains(panel)).toBe(false);
    expect(sectionKeys(menu)).toEqual(['first', 'second']);
    expect(fieldsets[0].querySelector(':scope > legend').textContent).toBe('Title of first');
    expect(fieldsets[0].querySelector('input')).not.toBeNull();
    expect(itemTexts(menu)).toEqual(['Insert column left', 'Insert column right']);
  });

  it('should read the list from the `items` of the object form too', () => {
    createGrid({ dropdownMenu: { items: ['col_left', inputSection('probe')] } });

    const menu = openMenu();

    expect(sectionKeys(menu)).toEqual(['probe']);
    expect(itemTexts(menu)).toEqual(['Insert column left']);
  });

  it('should hand render() the visual column, the instance and a close() that closes the menu', () => {
    const render = jest.fn();

    createGrid({ dropdownMenu: ['col_left', { key: 'probe', title: 'Probe', render }] });

    const menu = openMenu(2);
    const [element, context] = render.mock.calls[render.mock.calls.length - 1];

    expect(element.dataset.key).toBe('probe');
    expect(context.hot).toBe(hot);
    expect(context.column).toBe(2);

    context.close();

    expect(menu.isClosed()).toBe(true);
  });

  describe('a list given as a function', () => {
    it('should be called on each open with the instance and the column the menu opens for', () => {
      const list = jest.fn(({ column }) => [
        'col_left',
        ...(column === 0 ? [] : ['col_right', inputSection('notFirst')]),
      ]);

      createGrid({ dropdownMenu: list });

      let menu = openMenu(0);

      expect(list).toHaveBeenLastCalledWith({ hot, column: 0 });
      expect(itemTexts(menu)).toEqual(['Insert column left']);
      expect(sectionKeys(menu)).toEqual([]);
      expect(menu.container.getAttribute('role')).toBe('menu');

      hot.getPlugin('dropdownMenu').close();
      menu = openMenu(1);

      expect(list).toHaveBeenLastCalledWith({ hot, column: 1 });
      expect(itemTexts(menu)).toEqual(['Insert column left', 'Insert column right']);
      expect(sectionKeys(menu)).toEqual(['notFirst']);
      expect(menu.container.getAttribute('role')).toBe('group');
    });

    it('should work as the `items` of the object form', () => {
      createGrid({ dropdownMenu: { items: ({ column }) => (column === 1 ? ['col_right'] : ['col_left']) } });

      expect(itemTexts(openMenu(1))).toEqual(['Insert column right']);
    });

    it('should not be called while the plugin is enabled, when the grid has no data yet', () => {
      const list = jest.fn(({ hot: instance }) => (instance.countCols() > 0 ? ['col_left'] : []));

      expect(() => createGrid({ dropdownMenu: list })).not.toThrow();
      expect(list).not.toHaveBeenCalled();
    });

    it('should build the list for a command run before the first open, with column -1 when nothing is selected', () => {
      const list = jest.fn(() => ['col_left']);

      createGrid({ dropdownMenu: list });
      hot.getPlugin('dropdownMenu').executeCommand('col_left');

      expect(list).toHaveBeenCalledWith({ hot, column: -1 });
    });

    it('should show no items and warn once when the function returns no array', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      createGrid({ dropdownMenu: () => 'col_left' });
      hot.selectColumns(0);
      hot.getPlugin('dropdownMenu').open({ top: 0, left: 0 });
      hot.getPlugin('dropdownMenu').close();
      hot.getPlugin('dropdownMenu').open({ top: 0, left: 0 });

      const reports = warn.mock.calls.filter(([message]) => String(message).includes('must return an array'));

      expect(reports).toHaveLength(1);
    });

    it('should resolve an entry of a plugin that only makes its items available', () => {
      createGrid({
        hiddenColumns: true,
        dropdownMenu: () => ['col_left', 'hidden_columns_hide'],
      });

      expect(itemTexts(openMenu(1))).toEqual(['Insert column left', 'Hide column']);
    });

    it('should hand both menu hooks the items only, never a section', () => {
      const afterDefaultOptions = jest.fn();
      const beforeSetItems = jest.fn();

      createGrid({
        dropdownMenu: () => ['col_left', inputSection('probe')],
        afterDropdownMenuDefaultOptions: afterDefaultOptions,
        beforeDropdownMenuSetItems: beforeSetItems,
      });
      openMenu(1);

      const defaults = afterDefaultOptions.mock.calls[afterDefaultOptions.mock.calls.length - 1][0].items;
      const finalItems = beforeSetItems.mock.calls[beforeSetItems.mock.calls.length - 1][0];

      expect(defaults.some(item => typeof item.render === 'function')).toBe(false);
      expect(finalItems.map(item => item.key)).toEqual(['col_left']);
    });
  });

  it('should read a function title on each open', () => {
    let title = 'First';

    createGrid({ dropdownMenu: ['col_left', inputSection('probe', { title: () => title })] });

    expect(openMenu().container.querySelector('legend').textContent).toBe('First');

    hot.getPlugin('dropdownMenu').close();
    title = 'Second';

    expect(openMenu().container.querySelector('legend').textContent).toBe('Second');
  });

  it('should run the function render() returned when the menu closes, and remove the panel', () => {
    const cleanup = jest.fn();

    createGrid({ dropdownMenu: ['col_left', { key: 'probe', title: 'Probe', render: () => cleanup }] });

    const menu = openMenu();

    expect(cleanup).not.toHaveBeenCalled();

    hot.getPlugin('dropdownMenu').close();

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(menu.container.querySelector('.ht-menu-sections')).toBeNull();
  });

  it('should name the popup as a group and the items as the column actions while a section shows', () => {
    createGrid({ dropdownMenu: ['col_left', inputSection('probe')] });

    const menu = openMenu();

    expect(menu.container.getAttribute('role')).toBe('group');
    expect(menu.container.getAttribute('aria-label')).toBe('Column menu');

    const items = menu.container.querySelector(':scope > .ht_master');

    expect(items.getAttribute('role')).toBe('menu');
    expect(items.getAttribute('aria-label')).toBe('Column actions');
    expect(items.querySelector('.ht-menu-sections')).toBeNull();
  });

  it('should take both names from the language', () => {
    createGrid({ language: 'pl-PL', dropdownMenu: ['col_left', inputSection('probe')] });

    const menu = openMenu();

    expect(menu.container.getAttribute('aria-label')).toBe(plPL['DropdownMenu:label']);
    expect(menu.container.querySelector(':scope > .ht_master').getAttribute('aria-label'))
      .toBe(plPL['DropdownMenu:itemsLabel']);
  });

  it('should write no role and no name with ariaTags off, and keep the legend', () => {
    createGrid({ ariaTags: false, dropdownMenu: ['col_left', inputSection('probe')] });

    const menu = openMenu();

    expect(menu.container.hasAttribute('role')).toBe(false);
    expect(menu.container.hasAttribute('aria-label')).toBe(false);
    expect(menu.container.querySelector('legend').textContent).toBe('Title of probe');
  });

  it('should show the sections alone, with no menu grid in the tree, when the list holds no item', () => {
    createGrid({ dropdownMenu: [inputSection('probe')] });

    const menu = openMenu();

    expect(menu.isOpened()).toBe(true);
    expect(sectionKeys(menu)).toEqual(['probe']);

    const items = menu.container.querySelector(':scope > .ht_master');

    expect(items.hidden).toBe(true);
    expect(items.hasAttribute('role')).toBe(false);
    expect(menu.container.getAttribute('role')).toBe('group');
  });

  it('should close the menu it opened when a render() throws, and let the error through', () => {
    createGrid({
      dropdownMenu: ['col_left', { key: 'broken', title: 'Broken', render() { throw new Error('render failed'); } }],
    });

    const plugin = hot.getPlugin('dropdownMenu');

    hot.selectColumns(0);

    expect(() => plugin.open({ top: 0, left: 0 })).toThrowError('render failed');
    expect(plugin.menu.isClosed()).toBe(true);
    expect(plugin.menu.container.querySelector('.ht-menu-sections')).toBeNull();
  });

  it('should run the cleanup of a section drawn before the render() of another section threw', () => {
    const cleanup = jest.fn();

    createGrid({
      dropdownMenu: [
        'col_left',
        { key: 'first', title: 'First', render: () => cleanup },
        { key: 'broken', title: 'Broken', render() { throw new Error('render failed'); } },
      ],
    });
    hot.selectColumns(0);

    expect(() => hot.getPlugin('dropdownMenu').open({ top: 0, left: 0 })).toThrowError('render failed');
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('should destroy the menu grid and let the error through when a cleanup throws on close', () => {
    createGrid({
      dropdownMenu: [
        'col_left',
        { key: 'broken', title: 'Broken', render: () => () => { throw new Error('cleanup failed'); } },
      ],
    });

    const menu = openMenu();
    const destroy = jest.spyOn(menu.hotMenu, 'destroy');

    expect(() => hot.getPlugin('dropdownMenu').close()).toThrowError('cleanup failed');
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(menu.isClosed()).toBe(true);
    expect(menu.container.childElementCount).toBe(0);
  });

  it('should run the hide hook and hand the keyboard back to the grid when a cleanup throws on close', () => {
    const afterDropdownMenuHide = jest.fn();

    createGrid({
      afterDropdownMenuHide,
      dropdownMenu: [
        'col_left',
        { key: 'broken', title: 'Broken', render: () => () => { throw new Error('cleanup failed'); } },
      ],
    });
    openMenu();

    expect(() => hot.getPlugin('dropdownMenu').close()).toThrowError('cleanup failed');
    expect(afterDropdownMenuHide).toHaveBeenCalledTimes(1);
    expect(hot.isListening()).toBe(true);
  });

  it('should move Tab through the controls of a menu drawn inside a shadow root', () => {
    const host = document.createElement('div');
    const shadowContainer = document.createElement('div');

    document.body.appendChild(host);
    host.attachShadow({ mode: 'open' }).appendChild(shadowContainer);

    createGrid({
      dropdownMenu: {
        uiContainer: shadowContainer,
        items: ['col_left', {
          key: 'fields',
          title: 'Fields',
          render(element) {
            ['first', 'second', 'third'].forEach((id) => {
              const input = element.ownerDocument.createElement('input');

              input.dataset.id = id;
              element.appendChild(input);
            });
          },
        }],
      },
    });

    const menu = openMenu();
    const pressTab = () => document.documentElement.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true }));
    const focusedId = () => host.shadowRoot.activeElement?.dataset.id;

    expect(menu.enterSections(false)).toBe(true);
    expect(focusedId()).toBe('first');

    pressTab();

    // The document reports the shadow host as its active element, so the focused control is read through it.
    expect(document.activeElement).toBe(host);
    expect(focusedId()).toBe('second');

    pressTab();

    expect(focusedId()).toBe('third');

    hot.getPlugin('dropdownMenu').close();
    host.remove();
  });

  it('should build the list for the column of the active selection range', () => {
    const list = jest.fn(({ column }) => [column === 0 ? 'col_left' : 'col_right']);

    createGrid({ dropdownMenu: list });
    hot.selectCells([[0, 0, 0, 0], [0, 2, 0, 2]]);
    // The highlight moves back to the first range, as Enter does on the last cell of the last range.
    hot.selection.setActiveSelectionLayerIndex(0);
    list.mockClear();
    hot.getPlugin('dropdownMenu').open({ top: 0, left: 0 });

    expect(hot.getSelectedRangeActive().highlight.col).toBe(0);
    expect(list).toHaveBeenLastCalledWith({ hot, column: 0 });
    expect(hot.getPlugin('dropdownMenu').menu.menuItems.map(item => item.key)).toEqual(['col_left']);
  });

  it('should not report a section followed by a separator only, in its string or its object form', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({
      dropdownMenu: [
        'col_left',
        { key: 'first', title: 'First', render() {} },
        '---------',
        { name: '---------' },
      ],
    });
    openMenu();

    const messages = warn.mock.calls.map(([message]) => String(message)).filter(m => m.includes('stands before'));

    warn.mockRestore();
    expect(messages).toEqual([]);
  });

  it('should report every section listed before an item, once each', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({
      dropdownMenu: [
        { key: 'first', title: 'First', render() {} },
        { key: 'second', title: 'Second', render() {} },
        'col_left',
        'col_right',
      ],
    });
    openMenu();

    const messages = warn.mock.calls.map(([message]) => String(message)).filter(m => m.includes('stands before'));

    warn.mockRestore();
    expect(messages.length).toBe(2);
    expect(messages[0]).toContain('"first"');
    expect(messages[1]).toContain('"second"');
  });

  it('should not call a `title` function while the grid is being built', () => {
    const title = jest.fn(() => 'Columns');

    createGrid({ dropdownMenu: ['col_left', { key: 'note', title, render() {} }] });

    expect(title).not.toHaveBeenCalled();

    const menu = openMenu();

    expect(title).toHaveBeenCalledTimes(1);
    expect(menu.container.querySelector('.ht-menu-section legend').textContent).toBe('Columns');
  });

  it('should leave out, with one warning, a section whose `title` function returns an empty text', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({ dropdownMenu: ['col_left', { key: 'note', title: () => '  ', render() {} }] });

    const menu = openMenu();

    expect(menu.container.querySelector('.ht-menu-section')).toBeNull();
    hot.getPlugin('dropdownMenu').close();
    openMenu();

    const messages = warn.mock.calls.map(([message]) => String(message)).filter(m => m.includes('empty text'));

    warn.mockRestore();
    expect(messages.length).toBe(1);
    expect(messages[0]).toContain('key: "note"');
  });

  it('should not run a command of a function list built for another column', () => {
    createGrid({ dropdownMenu: ({ column }) => (column === 0 ? ['remove_col'] : ['col_left']) });
    openMenu(0);
    hot.getPlugin('dropdownMenu').close();
    hot.selectColumns(1);

    // The list for column 1 holds no such command, so it is not registered, as for any command outside the list.
    expect(() => hot.getPlugin('dropdownMenu').executeCommand('remove_col')).toThrowError('not exists');
    expect(hot.countCols()).toBe(3);

    hot.selectColumns(0);
    hot.getPlugin('dropdownMenu').executeCommand('remove_col');

    expect(hot.countCols()).toBe(2);
  });

  it('should drop the group role and its name from the container when the menu closes', () => {
    createGrid({ dropdownMenu: ['col_left', inputSection('probe')] });

    const menu = openMenu();

    hot.getPlugin('dropdownMenu').close();

    expect(menu.container.hasAttribute('role')).toBe(false);
    expect(menu.container.hasAttribute('aria-label')).toBe(false);
    expect(menu.container.hasAttribute('data-ht-sections')).toBe(false);
  });

  it('should give the container back the role and the name it had before a section was drawn', () => {
    createGrid({ dropdownMenu: ({ column }) => (column === 0 ? ['col_left'] : ['col_left', inputSection('probe')]) });

    const plainMenu = openMenu(0);
    const role = plainMenu.container.getAttribute('role');
    const label = plainMenu.container.getAttribute('aria-label');

    hot.getPlugin('dropdownMenu').close();

    const menu = openMenu(1);

    expect(menu.container.getAttribute('role')).toBe('group');

    hot.getPlugin('dropdownMenu').close();

    expect(role).toBe('menu');
    expect(menu.container.getAttribute('role')).toBe(role);
    expect(menu.container.getAttribute('aria-label')).toBe(label);
  });

  it('should leave a role and a name the owner wrote on the container alone with ariaTags off', () => {
    createGrid({ ariaTags: false, dropdownMenu: ['col_left', inputSection('probe')] });

    const { container: menuContainer } = hot.getPlugin('dropdownMenu').menu;

    menuContainer.setAttribute('role', 'dialog');
    menuContainer.setAttribute('aria-label', 'Named by the page');
    openMenu();
    hot.getPlugin('dropdownMenu').close();

    expect(menuContainer.getAttribute('role')).toBe('dialog');
    expect(menuContainer.getAttribute('aria-label')).toBe('Named by the page');
  });

  it('should leave out a section with no title and warn once, naming its key', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({
      dropdownMenu: ['col_left', { key: 'untitled', render() {} }, { key: 'blank', title: '  ', render() {} }],
    });

    const menu = openMenu();

    expect(menu.container.querySelector('.ht-menu-sections')).toBeNull();

    const reports = warn.mock.calls.map(([message]) => String(message)).filter(message => message.includes('`title`'));

    expect(reports).toHaveLength(2);
    expect(reports[0]).toContain('"untitled"');
    expect(reports[1]).toContain('"blank"');
  });

  it('should leave out a section with no key and warn once', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({ dropdownMenu: ['col_left', { title: 'No key', render() {} }] });

    const menu = openMenu();

    expect(menu.container.querySelector('.ht-menu-sections')).toBeNull();
    expect(warn.mock.calls.filter(([message]) => String(message).includes('non-empty string `key`'))).toHaveLength(1);
  });

  it('should draw a section listed before an item below the items, and warn once about the order', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({ dropdownMenu: ['col_left', inputSection('early'), 'col_right'] });

    const menu = openMenu();

    expect(itemTexts(menu)).toEqual(['Insert column left', 'Insert column right']);
    expect(sectionKeys(menu)).toEqual(['early']);

    hot.getPlugin('dropdownMenu').close();
    openMenu();

    expect(warn.mock.calls.filter(([message]) => String(message).includes('stands before a menu item')))
      .toHaveLength(1);
  });

  it('should let an item object change a known item by its key, and keep what the object leaves out', () => {
    createGrid({
      manualColumnFreeze: true,
      dropdownMenu: [{ key: 'col_left', name: 'Add before' }, { key: 'freeze_column', name: 'Pin' }, 'col_right'],
    });

    const items = openMenu(1).hotMenu.getSourceData();

    expect(items.map(item => item.key)).toEqual(['col_left', 'freeze_column', 'col_right']);
    expect(items[0].name).toBe('Add before');
    expect(typeof items[0].callback).toBe('function');
    expect(items[1].name).toBe('Pin');
    expect(typeof items[1].callback).toBe('function');

    hot.getPlugin('dropdownMenu').close();
    hot.selectColumns(1);
    hot.getPlugin('dropdownMenu').executeCommand('col_left');

    expect(hot.countCols()).toBe(4);
  });

  it('should keep the object form of `items`, keys mapped to items, working with no section', () => {
    createGrid({ dropdownMenu: { items: { col_left: {}, own: { name: 'Own item' } } } });

    const menu = openMenu();

    expect(itemTexts(menu)).toEqual(['Insert column left', 'Own item']);
    expect(menu.container.querySelector('.ht-menu-sections')).toBeNull();
  });

  it('should name the retired key the list holds when the section it places stands before an item', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({
      dropdownMenu: ['old_probe', '---------', 'col_left'],
      afterDropdownMenuDefaultOptions(options) {
        options.items.push({ key: 'probe', title: 'Probe', render() {}, retiredKeys: ['old_probe'] });
      },
    });
    openMenu();

    const messages = warn.mock.calls.map(([message]) => String(message))
      .filter(message => message.includes('stands before a menu item'));

    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('"old_probe"');
    expect(messages[0]).toContain('"probe" section');
  });

  describe('the pointer and the keyboard in the sections', () => {
    const SUB_MENU_HOVER_DELAY = 300;

    /**
     * Waits until the menu lifts the hover guard it arms for two frames after it is positioned.
     *
     * @returns {Promise<void>}
     */
    function waitForHoverGuard() {
      return new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)));
      });
    }

    /**
     * Dispatches a mouse event of the given type on an element.
     *
     * @param {HTMLElement} target The element.
     * @param {string} type The event type.
     * @param {object} [init] Extra event options.
     */
    function pointer(target, type, init = {}) {
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
    }

    /**
     * Moves the pointer onto the cell of an item row, as a real move does: `mouseover` and then `mousemove`.
     *
     * @param {object} menu The opened menu.
     * @param {number} row The item row.
     */
    function moveOntoItem(menu, row) {
      const cell = menu.hotMenu.getCell(row, 0);

      pointer(cell, 'mouseover');
      pointer(cell, 'mousemove');
    }

    /**
     * Presses Tab, or Shift+Tab, on the document.
     *
     * @param {boolean} [shift=false] `true` for Shift+Tab.
     */
    function pressTab(shift = false) {
      document.documentElement.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Tab', code: 'Tab', keyCode: 9, shiftKey: shift, bubbles: true, cancelable: true,
      }));
    }

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should not return Shift+Tab to an item the pointer left before a move over the items that is on no cell',
      async() => {
        createGrid({ dropdownMenu: ['col_left', 'col_right', 'remove_col', inputSection('fields')] });

        const menu = openMenu();

        const items = menu.hotMenu.rootElement.querySelector(':scope > .ht_master');

        await waitForHoverGuard();
        moveOntoItem(menu, 2);
        pointer(menu.hotMenu.getCell(2, 0), 'mouseout', { relatedTarget: items });

        expect(menu.enterSections(false)).toBe(true);

        pointer(items, 'mousemove');
        pressTab(true);

        expect(menu.hotMenu.getSelectedActive()[0]).toBe(0);
      });

    it('should return Shift+Tab to the item the pointer moved over while the keyboard was in the sections',
      async() => {
        createGrid({ dropdownMenu: ['col_left', 'col_right', 'remove_col', inputSection('fields')] });

        const menu = openMenu();

        await waitForHoverGuard();

        expect(menu.enterSections(false)).toBe(true);

        moveOntoItem(menu, 1);
        pressTab(true);

        expect(menu.hotMenu.getSelectedActive()[0]).toBe(1);
      });

    it('should not open a sub-menu a hover armed before Tab moved the keyboard into the sections', async() => {
      createGrid({ dropdownMenu: ['col_left', 'alignment', inputSection('fields')] });

      const menu = openMenu();

      await waitForHoverGuard();
      jest.useFakeTimers();
      pointer(menu.hotMenu.getCell(1, 0), 'mouseover');
      menu.getNavigator().toFirstItem();
      pressTab();
      jest.advanceTimersByTime(SUB_MENU_HOVER_DELAY);

      expect(menu.isAllSubMenusClosed()).toBe(true);
    });

    it('should open the sub-menu of the item the pointer rests on when no key is pressed', async() => {
      createGrid({ dropdownMenu: ['col_left', 'alignment', inputSection('fields')] });

      const menu = openMenu();

      await waitForHoverGuard();
      jest.useFakeTimers();
      pointer(menu.hotMenu.getCell(1, 0), 'mouseover');
      jest.advanceTimersByTime(SUB_MENU_HOVER_DELAY);

      expect(menu.isAllSubMenusClosed()).toBe(false);
    });
  });
});
