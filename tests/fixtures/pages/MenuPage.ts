import { type Locator, expect } from '@playwright/test';

/**
 * Where a popup renders: a `Page`, a `FrameLocator`, or a `Locator` of the element that holds it
 * (the `uiContainer` of a grid in another document). All three can build a locator from a selector.
 */
export type UiScope = {
  locator(selector: string): Locator;
};

/**
 * The menu a `MenuPage` reads: the context menu, the column (dropdown) menu, or the sheets bar menu.
 */
export type MenuKind = 'context' | 'dropdown' | 'sheetsBar';

/**
 * A box in viewport coordinates, read in the page.
 */
export type Box = { top: number, left: number, bottom: number, right: number, width: number, height: number };

/**
 * The state of one menu item, read from its element.
 */
export type MenuItemState = {
  role: string | null;
  disabled: boolean;
  checked: boolean | 'mixed' | null;
  ariaLabel: string | null;
};

/**
 * What an item exposes to assistive technology beside its role and name: whether it is marked
 * disabled for assistive technology, whether its submenu is expanded (`null` for an item that opens
 * no submenu), and its tab index (`null` when it sets none).
 */
export type MenuItemAttributes = {
  ariaDisabled: boolean;
  expanded: boolean | null;
  tabIndex: number | null;
};

/**
 * What a separator exposes to assistive technology: its role, its accessible label, and whether it
 * can take the focus.
 */
export type MenuSeparatorState = {
  role: string | null;
  ariaLabel: string | null;
  focusable: boolean;
};

/**
 * The class each menu kind puts on its container. A submenu's container carries the same class and
 * `<class>Sub_<item name>`.
 */
const MENU_CLASS: Record<MenuKind, string> = {
  context: 'htContextMenu',
  dropdown: 'htDropdownMenu',
  sheetsBar: 'htSheetsBarMenu',
};

/**
 * The path from a menu container to its own items: the `li` children of the menu's own `ul.ht-menu__list`.
 * It is written out from the container, so a list a section or an item holds (the Filters value list in
 * the column menu) never matches.
 */
const OWN_ITEMS = ':scope > ul.ht-menu__list > li';

/**
 * The check mark and the mixed mark a checkable item draws before its label, as text.
 */
const MARKS = '[\\u2713\\u2013]?';

/**
 * The selector of a top-level menu's container. A spec that must read the menu and the grid in one
 * evaluation (where the menu opens against a header) passes it into the page.
 *
 * @param {MenuKind} kind Which menu.
 * @returns {string} The selector.
 */
export function menuRootSelector(kind: MenuKind): string {
  const menuClass = MENU_CLASS[kind];

  return `.${menuClass}:not([class*="${menuClass}Sub_"])`;
}

/**
 * Escapes a label for an exact-match regular expression.
 *
 * @param {string} label The visible label.
 * @returns {string} The label with the regular expression characters escaped.
 */
export function escapeLabel(label: string): string {
  return label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The labels of a menu container's own items that the user can see: separators and items with no
 * box are left out (a hidden item is not drawn at all), and so is anything outside the menu's own
 * list, such as the Filters section of the column menu. The check mark, the mixed mark and the
 * submenu arrow are not part of a label. An item drawn by a custom `renderer` puts its element beside
 * the item wrapper, so its label is the text of the whole item.
 *
 * @param {Locator} root The menu container.
 * @returns {Promise<string[]>} The labels, top to bottom.
 */
export async function readMenuLabels(root: Locator): Promise<string[]> {
  return root.evaluate((container, cellSelector) => {
    return Array.from(container.querySelectorAll(cellSelector))
      .filter(cell => !cell.classList.contains('htSeparator'))
      .filter(cell => !Array.from(cell.classList).some(name => name.startsWith('htFiltersMenu')))
      .filter(cell => cell.getBoundingClientRect().height > 0)
      .map((cell) => {
        const source = cell.classList.contains('htCustomMenuRenderer') ? cell : (cell.querySelector('.htItemWrapper') ?? cell);
        const wrapper = source.cloneNode(true) as HTMLElement;

        wrapper.querySelectorAll('span.selected, span.htMixed, .htSubmenuIcon').forEach(mark => mark.remove());

        return (wrapper.textContent ?? '').trim();
      })
      .filter(label => label.length > 0);
  }, OWN_ITEMS);
}

/**
 * Page object for a Handsontable menu: the context menu, the column menu, the sheets bar menu, and
 * their submenus.
 *
 * A menu is a container with a `ul.ht-menu__list` list: each drawn item is an `li` of that list, a
 * submenu is a second container, and the highlighted item carries `current`. This class hides that DOM
 * from the specs.
 *
 * Every grid keeps its own menu containers, hidden while closed, so the root is the visible one: with
 * several grids in one scope it reads whichever menu of that kind is open.
 *
 * Keys stay with `page.keyboard` in the spec: nothing here presses a key.
 */
export class MenuPage {
  readonly scope: UiScope;
  readonly kind: MenuKind;
  readonly submenuName: string | null;
  readonly #root: Locator;
  readonly #items: Locator;

  /**
   * Builds the page object for one menu.
   *
   * @param {UiScope} scope Where the menu renders: the page, the frame of the grid, or the
   *   `uiContainer` element when that sits in another document.
   * @param {MenuKind} kind Which menu.
   * @param {string|null} submenuName The label of the item whose submenu this is, or `null` for the
   *   top-level menu. Use `submenu()` instead of passing it.
   */
  constructor(scope: UiScope, kind: MenuKind = 'context', submenuName: string | null = null) {
    const menuClass = MENU_CLASS[kind];

    this.scope = scope;
    this.kind = kind;
    this.submenuName = submenuName;
    this.#root = (submenuName === null
      ? scope.locator(menuRootSelector(kind))
      : scope.locator(`.${menuClass}.${menuClass}Sub_${submenuName.replace(/[^A-Za-z0-9]/g, '_')}`))
      .filter({ visible: true });
    this.#items = this.#root.locator(`${OWN_ITEMS}:not(.htSeparator)`);
  }

  /**
   * Waits for the menu to be open, with its items drawn.
   */
  async expectOpen(): Promise<void> {
    await expect(this.#root).toBeVisible();
    await expect(this.#items.first()).toBeVisible();
  }

  /**
   * Waits for the menu to be closed.
   */
  async expectClosed(): Promise<void> {
    await expect(this.#root).toBeHidden();
  }

  /**
   * The labels of the items the user can see, top to bottom. Separators, hidden items and the Filters
   * panel rows of the column menu are left out.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async itemLabels(): Promise<string[]> {
    return readMenuLabels(this.#root);
  }

  /**
   * One item, matched on its whole label. A check mark before the label is allowed.
   *
   * @param {string} label The item's visible label.
   * @returns {Locator} The item.
   */
  item(label: string): Locator {
    return this.#items.filter({ hasText: new RegExp(`^${MARKS}${escapeLabel(label)}$`) });
  }

  /**
   * Clicks one item. The caller asserts what the click did (the menu closed, a submenu opened).
   *
   * @param {string} label The item's visible label.
   */
  async clickItem(label: string): Promise<void> {
    await this.item(label).click();
  }

  /**
   * Moves the pointer over an item that opens a submenu, and waits for the submenu.
   *
   * @param {string} label The item's visible label.
   * @returns {Promise<MenuPage>} The submenu.
   */
  async hoverItem(label: string): Promise<MenuPage> {
    await this.item(label).hover();

    return this.submenu(label);
  }

  /**
   * The submenu of an item, once it is open.
   *
   * @param {string} label The label of the item that opens the submenu.
   * @returns {Promise<MenuPage>} The submenu.
   */
  async submenu(label: string): Promise<MenuPage> {
    const submenu = new MenuPage(this.scope, this.kind, label);

    await submenu.expectOpen();

    return submenu;
  }

  /**
   * What an item says about itself: its role, whether it is disabled, whether it is checked (`null`
   * for an item that cannot be checked), and its accessible label.
   *
   * @param {string} label The item's visible label.
   * @returns {Promise<MenuItemState>} The item's state.
   */
  async itemState(label: string): Promise<MenuItemState> {
    return this.item(label).evaluate((cell) => {
      const ariaChecked = cell.getAttribute('aria-checked');
      let checked: boolean | 'mixed' | null = null;

      if (ariaChecked === 'mixed' || cell.querySelector('span.htMixed')) {
        checked = 'mixed';
      } else if (ariaChecked === 'true' || cell.querySelector('span.selected')) {
        checked = true;
      } else if (ariaChecked === 'false') {
        checked = false;
      }

      return {
        role: cell.getAttribute('role'),
        disabled: cell.getAttribute('aria-disabled') === 'true' || cell.classList.contains('htDisabled'),
        checked,
        ariaLabel: cell.getAttribute('aria-label'),
      };
    });
  }

  /**
   * The label of the highlighted item, or `null` when no item is highlighted.
   *
   * @returns {Promise<string|null>} The label.
   */
  async highlightedItem(): Promise<string | null> {
    const highlighted = this.#root.locator(`${OWN_ITEMS}.current`);

    if (await highlighted.count() === 0) {
      return null;
    }

    return (await highlighted.innerText()).replace(new RegExp(`^${MARKS}`), '').trim();
  }

  /**
   * How many separators the menu draws.
   *
   * @returns {Promise<number>} The count.
   */
  async separatorCount(): Promise<number> {
    return this.#root.locator(`${OWN_ITEMS}.htSeparator`).count();
  }

  /**
   * How many elements of the menu were built by a document other than the one the menu is in. Such
   * an element keeps the other document's realm after it is appended, so the menu cannot match
   * it as one of its own elements, and a press on it runs nothing.
   *
   * @returns {Promise<number>} The count, 0 when every element belongs to the menu's document.
   */
  async elementsFromAnotherRealm(): Promise<number> {
    return this.#root.evaluate((root) => {
      const OwnElement = root.ownerDocument.defaultView!.Element;

      return [root, ...root.querySelectorAll('*')].filter(element => !(element instanceof OwnElement)).length;
    });
  }

  /**
   * The role of the element that holds the menu's items.
   *
   * @returns {Promise<string|null>} The role, or `null` when it has none.
   */
  async menuRole(): Promise<string | null> {
    return this.#root.getAttribute('role');
  }

  /**
   * Whether the browser focus is on the menu or on an element inside it.
   *
   * @returns {Promise<boolean>} `true` when the menu holds the focus.
   */
  async hasFocus(): Promise<boolean> {
    return this.#root.evaluate((menu) => {
      let active = menu.ownerDocument.activeElement;

      while (active?.shadowRoot?.activeElement) {
        active = active.shadowRoot.activeElement;
      }

      return active !== null && menu.contains(active);
    });
  }

  /**
   * What one item exposes to assistive technology beside its role and name.
   *
   * @param {string} label The item's visible label.
   * @returns {Promise<MenuItemAttributes>} The item's attributes.
   */
  async itemAttributes(label: string): Promise<MenuItemAttributes> {
    return this.item(label).evaluate((cell) => {
      const expanded = cell.getAttribute('aria-expanded');
      const tabIndex = cell.getAttribute('tabindex');

      return {
        ariaDisabled: cell.getAttribute('aria-disabled') === 'true',
        expanded: expanded === null ? null : expanded === 'true',
        tabIndex: tabIndex === null ? null : Number(tabIndex),
      };
    });
  }

  /**
   * What each separator exposes to assistive technology, top to bottom.
   *
   * @returns {Promise<MenuSeparatorState[]>} One entry per separator.
   */
  async separatorStates(): Promise<MenuSeparatorState[]> {
    return this.#root.locator(`${OWN_ITEMS}.htSeparator`).evaluateAll(cells => cells.map(cell => ({
      role: cell.getAttribute('role'),
      ariaLabel: cell.getAttribute('aria-label'),
      focusable: cell.hasAttribute('tabindex'),
    })));
  }

  /**
   * The width of the list that holds the items, in CSS pixels. Padding and borders the menu draws
   * around the list are not part of it.
   *
   * @returns {Promise<number>} The width.
   */
  async listWidth(): Promise<number> {
    // An item is a block that fills the list's content box, so its width is the list's width without the
    // padding and the borders the menu draws around it. Read from an item rather than from the list's
    // computed padding: a computed style here would tie every spec that imports this page to the theme axis.
    return this.#root.evaluate((menu, itemSelector) => (
      menu.querySelector(itemSelector)?.getBoundingClientRect().width ?? 0
    ), OWN_ITEMS);
  }

  /**
   * The labels of the items the browser window shows, read in one evaluation: `partial` holds every
   * item that is at least partly in the window, `full` only those that are whole in it.
   *
   * @returns {Promise<{ partial: string[], full: string[] }>} The labels, top to bottom.
   */
  async itemsInWindow(): Promise<{ partial: string[], full: string[] }> {
    return this.#items.evaluateAll((cells) => {
      const rows = cells
        .map((cell) => {
          const { top, bottom } = cell.getBoundingClientRect();

          return { label: (cell.textContent ?? '').trim(), top, bottom };
        })
        .filter(({ top, bottom }) => bottom > top && bottom > 0 && top < window.innerHeight)
        .sort((a, b) => a.top - b.top);

      return {
        partial: rows.map(({ label }) => label),
        full: rows.filter(({ top, bottom }) => top >= 0 && bottom <= window.innerHeight).map(({ label }) => label),
      };
    });
  }

  /**
   * Where the check mark of a checked item is drawn, in one evaluation: the item's box and the mark
   * glyph's box.
   *
   * @param {string} label The checked item's label.
   * @returns {Promise<{ item: Box, mark: Box }>} The boxes.
   */
  async checkMarkBoxes(label: string): Promise<{ item: Box, mark: Box }> {
    return this.item(label).evaluate((item) => {
      const toBox = (element: Element | null, what: string) => {
        if (!element) {
          throw new Error(`${what} is not in the DOM.`);
        }

        const { top, left, bottom, right, width, height } = element.getBoundingClientRect();

        return { top, left, bottom, right, width, height };
      };

      return {
        item: toBox(item, 'The item'),
        mark: toBox(item.querySelector('span.selected .ht-icon'), 'The check mark'),
      };
    });
  }
}
