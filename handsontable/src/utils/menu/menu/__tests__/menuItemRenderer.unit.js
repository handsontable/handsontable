import Handsontable from 'handsontable';
import { createMenuItemRenderer } from 'handsontable/utils/menu/menu/menuItemRenderer';
import { countMenuItemPositions, isItemChecked, isItemCheckable } from 'handsontable/utils/menu/menu/utils';
import { SEPARATOR } from 'handsontable/utils/menu/predefinedItems';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

const CHECK_MARK = String.fromCharCode(10003);
const MIXED_MARK = String.fromCharCode(8211);

/**
 * Builds the main grid the renderer takes the document, the settings and the sanitizer from.
 *
 * @param {object} [settings] Settings the main instance should report.
 * @returns {object}
 */
function createMainTableHot(settings = {}) {
  return {
    rootDocument: document,
    rootElement: document.createElement('div'),
    getSettings: () => settings,
  };
}

/**
 * Renders one item into a fresh `<li>` and hands back the element plus its item wrapper. An item that is no
 * separator is the only item of its menu.
 *
 * @param {object} item The menu item definition under test.
 * @param {object} [settings] Settings the main instance should report.
 * @returns {{ TD: HTMLLIElement, wrapper: HTMLElement }}
 */
function renderItem(item, settings) {
  const mainTableHot = createMainTableHot(settings);
  const TD = document.createElement('li');
  const position = item.name === SEPARATOR ? null : { position: 1, setSize: 1 };

  createMenuItemRenderer(mainTableHot)(TD, item, 0, position);

  return { TD, wrapper: TD.querySelector('.htItemWrapper') };
}

describe('menu/utils', () => {
  describe('isItemChecked', () => {
    it('should read a literal `true`', () => {
      expect(isItemChecked({ checked: true }, {})).toBe(true);
    });

    it('should call a function and read its result, bound to the passed instance', () => {
      const hot = { marker: 'the instance' };
      let seenThis = null;

      const result = isItemChecked({
        checked() {
          seenThis = this;

          return true;
        },
      }, hot);

      expect(result).toBe(true);
      expect(seenThis).toBe(hot);
    });

    it('should be false for an item that does not declare the flag at all', () => {
      expect(isItemChecked({}, {})).toBe(false);
    });

    it('should not treat a truthy non-boolean as checked', () => {
      // Mirrors `isItemDisabled`, which compares against `true` rather than coercing. A `name`
      // reading `'Read only'` must never be mistaken for a state.
      expect(isItemChecked({ checked: 'yes' }, {})).toBe(false);
      expect(isItemChecked({ checked: 1 }, {})).toBe(false);
      expect(isItemChecked({ checked: () => 'yes' }, {})).toBe(false);
    });
  });
});

describe('menuItemRenderer', () => {
  describe('the check mark of a checked item', () => {
    it('should build the mark as a real element, not as markup inside the label', () => {
      const { wrapper } = renderItem({ key: 'a', name: 'Read only', checked: true });
      const mark = wrapper.querySelector('span.selected');

      expect(mark).not.toBe(null);
      expect(mark.textContent).toBe(CHECK_MARK);
      expect(mark.tagName).toBe('SPAN');
    });

    it('should put the mark before the label, matching the DOM the label string used to produce', () => {
      const { wrapper } = renderItem({ key: 'a', name: 'Read only', checked: true });

      expect(wrapper.childNodes.length).toBe(2);
      expect(wrapper.childNodes[0].className).toBe('ht-menu__mark ht-menu__mark--checked selected');
      expect(wrapper.childNodes[1].textContent).toBe('Read only');
      expect(wrapper.textContent).toBe(`${CHECK_MARK}Read only`);
    });

    it('should keep the label out of the HTML sink, so no sanitizer is needed to render it', () => {
      // The whole point of DEV-2650: a checked item used to hand `fastInnerHTML` a label carrying
      // `<span class="selected">`, which a page enforcing Trusted Types rejects. `fastInnerHTML`
      // only reaches `innerHTML` for content shaped like markup, so a plain label takes the text
      // path. Asserted through the sanitizer, which is the one observer of that decision.
      const seen = [];
      const sanitizer = (html) => {
        seen.push(html);

        return html;
      };

      renderItem({ key: 'a', name: 'Read only', checked: true }, { sanitizer });

      expect(seen).toEqual([]);
    });

    it('should resolve a function form against the main instance', () => {
      let seenThis = null;
      const mainTableHot = createMainTableHot();
      const item = {
        key: 'a',
        name: 'Top',
        checked() {
          seenThis = this;

          return true;
        },
      };
      const TD = document.createElement('li');

      createMenuItemRenderer(mainTableHot)(TD, item, 0, { position: 1, setSize: 1 });

      expect(seenThis).toBe(mainTableHot);
      expect(TD.querySelector('span.selected')).not.toBe(null);
    });

    it('should draw no mark for an unchecked item', () => {
      const { wrapper } = renderItem({ key: 'a', name: 'Read only', checked: () => false });

      expect(wrapper.querySelector('span.selected')).toBe(null);
      expect(wrapper.querySelector('span.htMixed')).toBe(null);
      expect(wrapper.textContent).toBe('Read only');
    });

    it('should draw a dash, not a check mark, for a partly-checked item (DEV-124)', () => {
      const { wrapper } = renderItem({ key: 'a', name: 'Read only', checked: () => 'mixed' });

      // Its own class, not `selected`: that class carries the check glyph's mask and the active-row
      // background, and a partly-on item is neither.
      expect(wrapper.querySelector('span.selected')).toBe(null);
      expect(wrapper.querySelectorAll('span.htMixed').length).toBe(1);
      expect(wrapper.firstChild.className).toBe('ht-menu__mark ht-menu__mark--mixed htMixed');
      expect(wrapper.textContent).toBe(`${MIXED_MARK}Read only`);
    });

    it('should keep drawing the check mark, and only it, for a checked item', () => {
      const { wrapper } = renderItem({ key: 'a', name: 'Read only', checked: () => true });

      expect(wrapper.querySelector('span.htMixed')).toBe(null);
      expect(wrapper.firstChild.className).toBe('ht-menu__mark ht-menu__mark--checked selected');
      expect(wrapper.textContent).toBe(`${CHECK_MARK}Read only`);
    });

    it('should draw no mark for an item that never declares the flag', () => {
      const { wrapper } = renderItem({ key: 'a', name: 'Insert row above' });

      expect(wrapper.querySelector('span.selected')).toBe(null);
    });

    it('should leave an item with its own renderer alone', () => {
      // A custom renderer owns the wrapper's content, so the mark is not ours to add there.
      const custom = document.createElement('span');
      const { TD } = renderItem({
        key: 'a',
        name: 'Custom',
        checked: true,
        renderer: () => custom,
      });

      expect(TD.querySelector('span.selected')).toBe(null);
      expect(TD.contains(custom)).toBe(true);
    });
  });

  describe('the `aria-checked` state of a checkable item', () => {
    it('should follow the `checked` flag when the item declares no `ariaChecked`', () => {
      const { TD } = renderItem({
        key: 'a',
        name: 'Read only',
        checkable: true,
        ariaLabel: 'Read only',
        checked: true,
      }, { ariaTags: true });

      expect(TD.getAttribute('aria-checked')).toBe('true');
      expect(TD.getAttribute('role')).toBe('menuitemcheckbox');
      expect(TD.getAttribute('aria-label')).toBe('Read only');
    });

    it('should report false for a checkable item that is not checked', () => {
      const { TD } = renderItem({
        key: 'a',
        name: 'Read only',
        checkable: true,
        ariaLabel: 'Read only',
        checked: () => false,
      }, { ariaTags: true });

      expect(TD.getAttribute('aria-checked')).toBe('false');
    });

    it('should announce a partly-checked item as mixed (DEV-124)', () => {
      // Announcing it as "true" is the accessibility half of the bug: a screen reader told the user
      // a mostly-writable selection was read-only.
      const { TD } = renderItem({
        key: 'a',
        name: 'Read only',
        checkable: true,
        checked: () => 'mixed',
      }, { ariaTags: true });

      expect(TD.getAttribute('role')).toBe('menuitemcheckbox');
      expect(TD.getAttribute('aria-checked')).toBe('mixed');
      expect(TD.getAttribute('aria-label')).toBe('Read only');
    });

    it('should still honor an explicit `ariaChecked`, which predates the flag', () => {
      const { TD } = renderItem({
        key: 'a',
        name: 'Read only',
        checkable: true,
        ariaLabel: 'Read only',
        ariaChecked: () => true,
      }, { ariaTags: true });

      expect(TD.getAttribute('aria-checked')).toBe('true');
    });

    it('should announce an item that declares only `checked` as a checkbox', () => {
      // The border items and the read-only comment item declare `checked` and not `checkable`.
      // Announcing them as a plain `menuitem` would leave the visible mark with nothing behind
      // it - `aria-checked` is only valid on `menuitemcheckbox` - so the checked and unchecked
      // states would sound identical. That is worse than what they did before DEV-2650, when the
      // marker at least reached the accessible name (as raw markup).
      const { TD } = renderItem({ key: 'a', name: 'Top', checked: true }, { ariaTags: true });

      expect(TD.getAttribute('role')).toBe('menuitemcheckbox');
      expect(TD.getAttribute('aria-checked')).toBe('true');
      expect(TD.getAttribute('aria-label')).toBe('Top');
    });

    it('should label such an item from its name, never `undefined`', () => {
      // These items declare no `ariaLabel`, and the checkbox branch used to read one
      // unconditionally - which would have written the string "undefined" as the accessible name.
      const { TD } = renderItem({ key: 'a', name: 'Top', checked: () => false }, { ariaTags: true });

      expect(TD.getAttribute('aria-label')).toBe('Top');
      expect(TD.getAttribute('aria-checked')).toBe('false');
    });

    it('should leave an item that declares no state a plain menu item', () => {
      const { TD } = renderItem({ key: 'a', name: 'Insert row above' }, { ariaTags: true });

      expect(TD.getAttribute('role')).toBe('menuitem');
      expect(TD.getAttribute('aria-checked')).toBe(null);
    });

    it('should not turn a custom item carrying an unrelated `checked` into a checkbox', () => {
      // `checked` is a common property name. Reading it by presence rather than by type would
      // change the role of somebody's existing item on upgrade, purely because of the name.
      expect(isItemCheckable({ key: 'a', name: 'Sync', checked: 'pending' })).toBe(false);
      expect(isItemCheckable({ key: 'a', name: 'Sync', checked: 1 })).toBe(false);

      const { TD } = renderItem({ key: 'a', name: 'Sync', checked: 'pending' }, { ariaTags: true });

      expect(TD.getAttribute('role')).toBe('menuitem');
    });

    it('should keep an unchecked item a checkbox, so its state is still announced', () => {
      // Read from the resolved value instead, an item would only be a checkbox while checked, and
      // unchecking it would drop the `aria-checked="false"` that conveys the state.
      expect(isItemCheckable({ key: 'a', name: 'Top', checked: false })).toBe(true);
      expect(isItemCheckable({ key: 'a', name: 'Top', checked: () => false })).toBe(true);
    });
  });

  describe('the disabled state of an item', () => {
    it('should call the `disabled` callback once per render and mark the item from that answer', () => {
      // A `disabled()` callback may walk the whole selection (the comment items do), so the
      // renderer asks once and reuses the answer for `aria-disabled` and the class. A disabled item stays
      // reachable, so it keeps its `tabindex`: the keyboard reaches it and it says it is disabled.
      const disabled = jest.fn(() => true);
      const { TD } = renderItem({ key: 'a', name: 'Delete comment', disabled }, { ariaTags: true });

      expect(disabled).toHaveBeenCalledTimes(1);
      expect(TD.getAttribute('aria-disabled')).toBe('true');
      expect(TD.getAttribute('tabindex')).toBe('-1');
      expect(TD.classList.contains('htDisabled')).toBe(true);
    });

    it('should leave an enabled item focusable and not mark it as disabled', () => {
      const disabled = jest.fn(() => false);
      const { TD } = renderItem({ key: 'a', name: 'Delete comment', disabled }, { ariaTags: true });

      expect(disabled).toHaveBeenCalledTimes(1);
      expect(TD.getAttribute('aria-disabled')).toBe(null);
      expect(TD.getAttribute('tabindex')).toBe('-1');
      expect(TD.classList.contains('htDisabled')).toBe(false);
    });
  });

  describe('a separator', () => {
    it('should be exposed as a separator with no name and no tab stop', () => {
      const { TD } = renderItem({ name: SEPARATOR }, { ariaTags: true });

      expect(TD.getAttribute('role')).toBe('separator');
      expect(TD.hasAttribute('aria-label')).toBe(false);
      expect(TD.hasAttribute('tabindex')).toBe(false);
      expect(TD.classList.contains('htSeparator')).toBe(true);
    });

    it('should hold no label element, also on an element reused from an item that had one', () => {
      const TD = document.createElement('li');
      const render = createMenuItemRenderer(createMainTableHot({ ariaTags: true }));

      render(TD, { key: 'a', name: 'Top' }, 0, { position: 1, setSize: 1 });

      expect(TD.querySelector('.ht-menu__label')).not.toBe(null);

      render(TD, { name: SEPARATOR }, 0, null);

      expect(TD.childElementCount).toBe(0);
    });

    it('should drop the item attributes a reused element carried from an earlier item', () => {
      const separator = { name: SEPARATOR };
      const item = { key: 'a', name: 'Top', checked: true, disabled: true, submenu: { items: [] } };
      const TD = document.createElement('li');
      const render = createMenuItemRenderer(createMainTableHot({ ariaTags: true }));

      render(TD, item, 0, { position: 1, setSize: 1 });
      render(TD, separator, 0, null);

      expect(TD.getAttribute('role')).toBe('separator');
      expect(TD.hasAttribute('aria-label')).toBe(false);
      expect(TD.hasAttribute('aria-checked')).toBe(false);
      expect(TD.hasAttribute('aria-disabled')).toBe(false);
      expect(TD.hasAttribute('aria-expanded')).toBe(false);
      expect(TD.hasAttribute('aria-posinset')).toBe(false);
      expect(TD.hasAttribute('aria-setsize')).toBe(false);
    });

    it('should drop the tab stop a reused element carried from an enabled item', () => {
      const separator = { name: SEPARATOR };
      const item = { key: 'b', name: 'Enabled' };
      const TD = document.createElement('li');
      const render = createMenuItemRenderer(createMainTableHot({ ariaTags: true }));

      render(TD, item, 0, { position: 1, setSize: 1 });

      expect(TD.getAttribute('tabindex')).toBe('-1');

      render(TD, separator, 0, null);

      expect(TD.getAttribute('role')).toBe('separator');
      expect(TD.hasAttribute('tabindex')).toBe(false);
    });

    it('should give a reused separator element the position of the item it shows next', () => {
      const separator = { name: SEPARATOR };
      const item = { key: 'c', name: 'Next' };
      const TD = document.createElement('li');
      const render = createMenuItemRenderer(createMainTableHot({ ariaTags: true }));

      render(TD, separator, 0, null);

      expect(TD.hasAttribute('aria-posinset')).toBe(false);

      render(TD, item, 0, { position: 1, setSize: 1 });

      expect(TD.getAttribute('role')).toBe('menuitem');
      expect(TD.getAttribute('aria-posinset')).toBe('1');
      expect(TD.getAttribute('aria-setsize')).toBe('1');
    });

    it('should write no ARIA when `ariaTags` is off', () => {
      const { TD } = renderItem({ name: SEPARATOR }, { ariaTags: false });

      expect(TD.hasAttribute('role')).toBe(false);
      expect(TD.hasAttribute('aria-label')).toBe(false);
      expect(TD.classList.contains('htSeparator')).toBe(true);
    });
  });
  describe('the position of an item (DEV-4172)', () => {
    /**
     * Renders every item of a menu into its own `<li>` and reads the position ARIA back.
     *
     * @param {object[]} items The menu items.
     * @param {object} [options] The options.
     * @param {boolean} [options.ariaTags] The main grid's `ariaTags` setting.
     * @returns {Array<[string | null, string | null]>} `[aria-posinset, aria-setsize]` per item.
     */
    function renderPositions(items, { ariaTags = true } = {}) {
      const render = createMenuItemRenderer(createMainTableHot({ ariaTags }));
      const { positions, setSize } = countMenuItemPositions(items);

      return items.map((item, index) => {
        const TD = document.createElement('li');

        render(TD, item, index, positions[index] ? { position: positions[index], setSize } : null);

        return [TD.getAttribute('aria-posinset'), TD.getAttribute('aria-setsize')];
      });
    }

    it('should number the items in order and leave the separators out of the count', () => {
      const positions = renderPositions([
        { name: 'A' },
        { name: SEPARATOR },
        { name: 'B' },
        { name: 'C' },
        { name: SEPARATOR },
        { name: 'D' },
      ]);

      expect(positions).toEqual([
        ['1', '4'],
        [null, null],
        ['2', '4'],
        ['3', '4'],
        [null, null],
        ['4', '4'],
      ]);
    });

    it('should count a disabled item and an item that cannot be selected', () => {
      const positions = renderPositions([
        { name: 'A', disabled: true },
        { name: 'B', disableSelection: true },
        { name: 'C', checked: true },
      ]);

      expect(positions).toEqual([['1', '3'], ['2', '3'], ['3', '3']]);
    });

    it('should write no position when `ariaTags` is off', () => {
      const positions = renderPositions([{ name: 'A' }, { name: 'B' }], { ariaTags: false });

      expect(positions).toEqual([[null, null], [null, null]]);
    });

    it('should count the items in one walk over the list', () => {
      const items = Array.from({ length: 50 }, (_, index) => ({ name: `Item ${index}` }));

      expect(countMenuItemPositions(items)).toEqual({
        positions: items.map((item, index) => index + 1),
        setSize: 50,
      });
    });
  });

  describe('the element of an item', () => {
    it('should draw an item into a list element, with no table row around it', () => {
      const { TD } = renderItem({ name: 'Insert row above' }, { ariaTags: true });

      expect(TD.tagName).toBe('LI');
      expect(TD.getAttribute('role')).toBe('menuitem');
    });

    it('should keep the list view\'s own classes on the element when an item is drawn again', () => {
      const TD = document.createElement('li');
      const render = createMenuItemRenderer(createMainTableHot({ ariaTags: true }));

      TD.classList.add('ht-list__item');
      render(TD, { name: 'More', submenu: { items: [] } }, 0, { position: 1, setSize: 1 });

      expect(TD.classList.contains('htSubmenu')).toBe(true);

      render(TD, { name: 'Plain' }, 0, { position: 1, setSize: 1 });

      expect(TD.classList.contains('htSubmenu')).toBe(false);
      expect(TD.classList.contains('ht-list__item')).toBe(true);
      expect(TD.hasAttribute('aria-expanded')).toBe(false);
    });

    it('should hand a custom item renderer the main grid, the wrapper, the index and the item\'s label', () => {
      const mainTableHot = createMainTableHot();
      const TD = document.createElement('li');
      const renderer = jest.fn(() => document.createElement('span'));

      createMenuItemRenderer(mainTableHot)(TD, { name: 'Custom', renderer }, 3, { position: 4, setSize: 4 });

      expect(renderer).toHaveBeenCalledWith(mainTableHot, TD.querySelector('.htItemWrapper'), 3, 0, 'name', 'Custom');
      expect(TD.classList.contains('htCustomMenuRenderer')).toBe(true);
    });
  });

  describe('the icons of an item in a menu of another document', () => {
    /**
     * Renders one item into a cell of another document, with a theme manager whose icons renderer
     * records every element it is handed, as a renderer that fills the element later (a React root,
     * a custom element) keeps it.
     *
     * @param {object} item The menu item definition under test.
     * @returns {{ TD: HTMLLIElement, rendered: HTMLElement[], menuDocument: Document }}
     */
    function renderInAnotherDocument(item) {
      const menuDocument = document.implementation.createHTMLDocument('menu');
      const rendered = [];
      const themeManager = {
        createIcon: jest.fn((name, options = {}) => {
          const element = (options.document ?? document).createElement('i');

          rendered.push(element);

          return element;
        }),
      };
      const mainTableHot = {
        rootDocument: document,
        rootElement: document.createElement('div'),
        getSettings: () => ({}),
        themeManager,
      };
      const TD = menuDocument.createElement('li');

      menuDocument.body.appendChild(TD);
      createMenuItemRenderer(mainTableHot)(TD, item, 0, { position: 1, setSize: 1 });

      return { TD, rendered, menuDocument };
    }

    it('should show the very element the icons renderer filled for a submenu arrow', () => {
      const item = { key: 'a', name: 'More', submenu: { items: [] } };
      const { TD, rendered, menuDocument } = renderInAnotherDocument(item);

      expect(rendered).toHaveLength(1);
      expect(rendered[0].ownerDocument === menuDocument).toBe(true);
      expect(TD.querySelector('.htItemWrapper i') === rendered[0]).toBe(true);
    });

    it('should show the very element the icons renderer filled for a check mark', () => {
      const { TD, rendered, menuDocument } = renderInAnotherDocument({ key: 'a', name: 'On', checked: true });

      expect(rendered).toHaveLength(1);
      expect(rendered[0].ownerDocument === menuDocument).toBe(true);
      expect(TD.querySelector('span.selected i') === rendered[0]).toBe(true);
    });
  });
});

describe('menuItemRenderer: class names', () => {
  // The BEM names are the ones the stylesheets read; the 19.x names stay on the same elements as legacy names, kept
  // for good, so a stylesheet that reads them keeps working.
  it('should give every state its BEM name and keep the 19.x name beside it', () => {
    const container = document.body.appendChild(document.createElement('div'));
    const hot = new Handsontable(container, {
      data: [['A1']],
      licenseKey: TEST_LICENSE_KEY,
      contextMenu: {
        items: {
          plain: { name: 'Plain' },
          sep: '---------',
          off: { name: 'Off', disabled: true },
          checked: { name: 'Checked', checked: true },
          custom: { name: 'Custom', renderer: () => document.createElement('span') },
          parent: { name: 'Parent', submenu: { items: [{ key: 'parent:child', name: 'Child' }] } },
        },
      },
    });

    hot.selectCell(0, 0);
    hot.getPlugin('contextMenu').open({ top: 0, left: 0 });

    const menu = hot.getPlugin('contextMenu').menu;
    const items = [...menu.container.querySelectorAll(':scope > .ht-menu__list > li')];
    const byText = text => items.find(li => li.textContent.includes(text));

    expect(menu.container.classList).toContain('ht-menu');
    expect(menu.container.classList).toContain('ht-menu--context');
    expect(menu.container.classList).toContain('htMenu');
    expect(menu.container.classList).toContain('htContextMenu');
    expect(items.every(li => li.classList.contains('ht-menu__item'))).toBe(true);
    expect([...items[1].classList]).toEqual(expect.arrayContaining(['ht-menu__item--separator', 'htSeparator']));
    expect([...byText('Off').classList]).toEqual(expect.arrayContaining(['ht-menu__item--disabled', 'htDisabled']));
    expect([...items[4].classList])
      .toEqual(expect.arrayContaining(['ht-menu__item--custom', 'htCustomMenuRenderer']));
    expect([...byText('Parent').classList]).toEqual(expect.arrayContaining(['ht-menu__item--submenu', 'htSubmenu']));
    expect(byText('Plain').querySelector('.ht-menu__label.htItemWrapper')).not.toBeNull();
    // Layout only: WebKit exposed the label's `div` as a group, read as "menu item, group".
    expect(byText('Plain').querySelector('.ht-menu__label').getAttribute('role')).toBe('presentation');
    expect(byText('Checked').querySelector('.ht-menu__mark.ht-menu__mark--checked.selected')).not.toBeNull();
    // The tint of a checked item selects on the item's own modifier.
    expect(byText('Checked').classList).toContain('ht-menu__item--checked');
    expect(byText('Plain').classList).not.toContain('ht-menu__item--checked');
    expect(byText('Parent').querySelector('.ht-menu__submenu-icon.htSubmenuIcon')).not.toBeNull();

    menu.getNavigator().toFirstItem();

    expect(items[0].hasAttribute('data-ht-active')).toBe(true);
    expect(items[0].classList).toContain('current');

    menu.getNavigator().toNextItem();

    expect(items[0].hasAttribute('data-ht-active')).toBe(false);
    expect(items[0].classList).not.toContain('current');

    hot.destroy();
    container.remove();
  });
});

describe('menuItemRenderer: accessible names and submenu state', () => {
  /**
   * Opens a context menu with the given items on a fresh grid.
   *
   * @param {object} items The `items` of the context menu.
   * @returns {{ hot: object, items: HTMLElement[], container: HTMLElement }}
   */
  function openMenu(items) {
    const container = document.body.appendChild(document.createElement('div'));
    const hot = new Handsontable(container, {
      data: [['A1']],
      licenseKey: TEST_LICENSE_KEY,
      contextMenu: { items },
    });

    hot.selectCell(0, 0);
    hot.getPlugin('contextMenu').open({ top: 0, left: 0 });

    const menu = hot.getPlugin('contextMenu').menu;

    return { hot, container, items: [...menu.container.querySelectorAll(':scope > .ht-menu__list > li')] };
  }

  it('should name an item whose name holds markup by the text it shows, not by its tags', () => {
    const { hot, container, items } = openMenu({
      bold: { name: '<b>Bold</b> and <i>italic</i> label' },
      plain: { name: 'Plain' },
      checked: { name: '<b>Checked</b>', checked: true },
      named: { name: '<b>Shown</b>', checked: true, ariaLabel: 'Own name' },
    });

    expect(items[0].getAttribute('aria-label')).toBe('Bold and italic label');
    expect(items[1].getAttribute('aria-label')).toBe('Plain');
    expect(items[2].getAttribute('aria-label')).toBe('Checked');
    expect(items[3].getAttribute('aria-label')).toBe('Own name');

    hot.destroy();
    container.remove();
  });

  it('should say that an item opens a submenu, and nothing of the kind on other items', () => {
    const { hot, container, items } = openMenu({
      parent: { name: 'Parent', submenu: { items: [{ key: 'parent:child', name: 'Child' }] } },
      plain: { name: 'Plain' },
    });

    expect(items[0].getAttribute('aria-haspopup')).toBe('menu');
    expect(items[0].getAttribute('aria-expanded')).toBe('false');
    expect(items[1].hasAttribute('aria-haspopup')).toBe(false);
    expect(items[1].hasAttribute('aria-expanded')).toBe(false);

    hot.destroy();
    container.remove();
  });
});

describe('Menu: a submenu the keyboard opens', () => {
  it('takes the keys and its current item at once, and the DOM focus 150 ms later', async() => {
    jest.useFakeTimers();

    const container = document.body.appendChild(document.createElement('div'));
    const hot = new Handsontable(container, {
      data: [['A1']],
      licenseKey: TEST_LICENSE_KEY,
      contextMenu: {
        items: { parent: { name: 'Parent', submenu: { items: [{ key: 'parent:child', name: 'Child' }] } } },
      },
    });

    hot.selectCell(0, 0);
    hot.getPlugin('contextMenu').open({ top: 0, left: 0 });

    const menu = hot.getPlugin('contextMenu').menu;

    menu.getNavigator().toFirstItem();

    const subMenu = menu.openSubMenu(0, { deferFocus: true });

    subMenu.getNavigator().toFirstItem();

    const child = subMenu.getItemElement(0);

    // VoiceOver read the parent's expanded state, not the child, when the focus entered nodes built in the same task.
    expect(subMenu.getSelectedIndex()).toBe(0);
    expect(child.hasAttribute('data-ht-active')).toBe(true);
    expect(hot.getShortcutManager().getActiveContextName()).toBe(subMenu.shortcutsContextName);
    expect(document.activeElement === child).toBe(false);

    jest.advanceTimersByTime(150);

    expect(document.activeElement === child).toBe(true);

    hot.destroy();
    container.remove();
    jest.useRealTimers();
  });
});
