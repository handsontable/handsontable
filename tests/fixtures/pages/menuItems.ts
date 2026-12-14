import { type Page, type Locator, expect } from '@playwright/test';
import { ConsoleWarnings } from '../consoleWarnings';

/**
 * The substring every unresolved menu key warning contains.
 */
const UNRESOLVED_KEY_WARNING = 'does not match any available';

/**
 * The menu that is currently on screen.
 *
 * Menus render into a body-level `div.ht-portal`, one per grid, so they cannot be scoped to a grid
 * container. Handsontable removes the list of items when a menu closes, so filtering on visibility
 * resolves to the single open menu. The child combinator matters: a list a section holds (the Filters
 * value list) must never match as the menu's own.
 */
export function openMenu(page: Page, menuSelector: string): Locator {
  return page.locator(`${menuSelector}:visible > ul.ht-menu__list`);
}

/**
 * One visible menu row, matched on its whole label.
 *
 * The match is anchored because Playwright's `hasText` string form is a case-insensitive substring
 * match, and "Unfreeze column" contains "freeze column", so the plain form would click unfreeze when
 * asked for freeze.
 */
export function menuItem(page: Page, menuSelector: string, label: string): Locator {
  const exact = new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

  return page.locator(`${menuSelector} > ul.ht-menu__list > li:visible`).filter({ hasText: exact }).first();
}

/**
 * Picks one entry from the open menu by its whole label and waits for the menu to close.
 */
export async function clickMenuItem(page: Page, menuSelector: string, label: string): Promise<void> {
  await menuItem(page, menuSelector, label).click();
  await expect(openMenu(page, menuSelector)).toBeHidden();
}

/**
 * The labels of the menu's own rows that have a box.
 *
 * A hidden item is not drawn and a separator has no text, so neither is reported. The child chain
 * stops at the menu's own list: a list a section holds (the Filters value list) is never read as menu
 * entries.
 */
export async function visibleItemsOf(page: Page, menuSelector: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const ownList = document.querySelector(`${selector} > ul.ht-menu__list`);

    if (!ownList) {
      return [];
    }

    return Array.from(ownList.querySelectorAll(':scope > li'))
      .filter(cell => cell.getBoundingClientRect().height > 0)
      .map(cell => (cell.textContent ?? '').trim())
      .filter(label => label.length > 0);
  }, menuSelector);
}

/**
 * Starts collecting the unresolved-key console warnings and returns the collector.
 *
 * The list is filtered to the unresolved-key warning, so unrelated console noise cannot make an
 * assertion pass on its own.
 */
export function collectUnresolvedKeyWarnings(page: Page): ConsoleWarnings {
  return new ConsoleWarnings(page, UNRESOLVED_KEY_WARNING);
}
