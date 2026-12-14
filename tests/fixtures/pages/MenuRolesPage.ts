import { type Locator } from '@playwright/test';
import { MenuSeparatorRolePage } from './MenuSeparatorRolePage';

/**
 * The ARIA a menu's own markup carries: the container, the list of items between it and the items, and
 * every item. `gridNodes` counts the elements of the old nested-grid markup (a table, its parts, a scroll
 * holder) left in the container, which a menu built as a list never draws.
 */
export interface MenuListAria {
  containerRole: string | null;
  containerTabindex: string | null;
  listRole: string | null;
  listTabindex: string | null;
  itemRoles: Array<string | null>;
  gridNodes: number;
}

/**
 * Page Object for the menu roles spec, on the menu separator fixture: a grid with the context menu and
 * the column menu on their default items, built with either `ariaTags` value.
 *
 * A menu is a list rendered into a body-level portal. Its own list is read through child combinators
 * from the menu container, so a list a section holds is never read as the menu's own.
 */
export class MenuRolesPage extends MenuSeparatorRolePage {
  /**
   * An open menu, by its role and accessible name.
   *
   * @param {string} name The accessible name of the menu.
   * @returns {Locator} The menu.
   */
  menuNamed(name: string): Locator {
    return this.page.getByRole('menu', { name, exact: true });
  }

  /**
   * The container of an open menu, by its class, without the ghost table the grid measures it with.
   *
   * @param {string} menuSelector The menu container selector.
   * @returns {Locator} The menu container.
   */
  container(menuSelector: string): Locator {
    return this.page.locator(`${menuSelector}:not(.htGhostTable):visible`).first();
  }

  /**
   * The ARIA of the menu's own markup: the container's role and `tabindex`, the role and `tabindex` of
   * its list of items, the role of every item, and how many nested-grid elements the container holds.
   *
   * @param {string} menuSelector The menu container selector.
   * @returns {Promise<MenuListAria>} The menu's markup.
   */
  async ownListAria(menuSelector: string): Promise<MenuListAria> {
    return this.container(menuSelector).evaluate((container) => {
      const list = container.querySelector(':scope > ul.ht-menu__list');

      return {
        containerRole: container.getAttribute('role'),
        containerTabindex: container.getAttribute('tabindex'),
        listRole: list?.getAttribute('role') ?? null,
        listTabindex: list?.getAttribute('tabindex') ?? null,
        itemRoles: Array.from(list?.querySelectorAll(':scope > li') ?? [], item => item.getAttribute('role')),
        gridNodes: container.querySelectorAll('table, thead, tbody, tr, td, .wtHolder, .ht_master').length,
      };
    });
  }

  /**
   * The element that holds the browser focus.
   *
   * @returns {Locator} The focused element.
   */
  focused(): Locator {
    return this.page.locator(':focus');
  }
}
