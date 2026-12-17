import { test, expect, THEMES_TAG } from '../fixtures/test';
import { CONTEXT_MENU } from '../fixtures/pages/MenuSeparatorRolePage';
import { MenuItemPositionPage } from '../fixtures/pages/MenuItemPositionPage';

// Taller than an item row in every theme.
const TALL_RENDERER_HEIGHT = 60;

/**
 * A menu item has the height of a grid row as a minimum, as the menu grid's cell had: an item whose custom
 * `renderer` draws taller content grows to it. A fixed height clipped that content to one row.
 */
test.describe('menu item height', { tag: THEMES_TAG }, () => {
  let menu: MenuItemPositionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    menu = new MenuItemPositionPage(page, theme, bundle);
    await menu.goto();
  });

  test('grows an item to the content its custom renderer draws', async({ page }) => {
    await page.evaluate((height) => {
      (window as unknown as { hot: { updateSettings(settings: object): void } }).hot.updateSettings({
        contextMenu: {
          items: {
            row_above: {},
            tall: {
              name: 'Tall',
              renderer() {
                const element = document.createElement('div');

                element.textContent = 'Tall';
                element.style.height = `${height}px`;

                return element;
              },
            },
          },
        },
      });
    }, TALL_RENDERER_HEIGHT);
    await menu.openContextMenuByKeyboard();

    const items = page.locator(`${CONTEXT_MENU} > .ht-menu__list > .ht-menu__item`);
    const regular = await items.first().evaluate(element => element.getBoundingClientRect().height);
    const tall = await items.last().evaluate(element => ({
      height: element.getBoundingClientRect().height,
      clipped: element.scrollHeight > element.clientHeight,
    }));

    expect(tall.height).toBeGreaterThanOrEqual(TALL_RENDERER_HEIGHT);
    expect(tall.clipped).toBe(false);
    // A plain item keeps the height of a grid row.
    expect(regular).toBeLessThan(TALL_RENDERER_HEIGHT);
  });

  test('gives a plain item the height of a grid row in the theme', async({ page }) => {
    await menu.openContextMenuByKeyboard();

    const item = page.locator(`${CONTEXT_MENU} > .ht-menu__list > .ht-menu__item`).first();
    const { height, expected } = await item.evaluate((element) => {
      const probe = document.createElement('div');

      probe.style.cssText = 'position:absolute;visibility:hidden;'
        + 'height:calc(var(--ht-cell-vertical-padding) * 2 + var(--ht-line-height) + 1px)';
      element.appendChild(probe);

      const result = {
        height: element.getBoundingClientRect().height,
        expected: probe.getBoundingClientRect().height,
      };

      probe.remove();

      return result;
    });

    expect(expected).toBeGreaterThan(0);
    expect(Math.abs(height - expected)).toBeLessThanOrEqual(0.5);
  });
});
