import { test, expect, THEMES_TAG } from '../fixtures/test';
import { CONTEXT_MENU, DROPDOWN_MENU } from '../fixtures/pages/MenuSeparatorRolePage';
import { MenuItemPositionPage } from '../fixtures/pages/MenuItemPositionPage';

const CUSTOM_LABEL = 'Custom';

/**
 * Sets the items of a menu to one built-in item and one item with a custom `renderer`.
 *
 * @param {MenuItemPositionPage} menu The page.
 * @param {'contextMenu' | 'dropdownMenu'} setting The menu setting.
 * @param {string} builtInKey The key of the built-in item.
 */
async function useCustomItem(
  menu: MenuItemPositionPage,
  setting: 'contextMenu' | 'dropdownMenu',
  builtInKey: string,
): Promise<void> {
  await menu.page.evaluate(({ settingName, key, label }) => {
    (window as unknown as { hot: { updateSettings(settings: object): void } }).hot.updateSettings({
      [settingName]: {
        items: {
          [key]: {},
          custom: {
            name: label,
            renderer() {
              const element = document.createElement('div');

              element.textContent = label;

              return element;
            },
          },
        },
      },
    });
  }, { settingName: setting, key: builtInKey, label: CUSTOM_LABEL });
}

/**
 * The keyboard's place shows on an item with a custom `renderer` in the context menu and the column
 * menu, with the same inset mark as a built-in item. Only the sheets bar's menus marked it before, so
 * the arrow keys moved onto a custom item and nothing on the screen showed it.
 */
test.describe('menu custom item focus mark', { tag: THEMES_TAG }, () => {
  let menu: MenuItemPositionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    menu = new MenuItemPositionPage(page, theme, bundle);
    await menu.goto();
  });

  for (const { name, setting, selector, builtInKey, builtInLabel } of [
    {
      name: 'context menu',
      setting: 'contextMenu' as const,
      selector: CONTEXT_MENU,
      builtInKey: 'row_above',
      builtInLabel: 'Insert row above',
    },
    {
      name: 'column menu',
      setting: 'dropdownMenu' as const,
      selector: DROPDOWN_MENU,
      builtInKey: 'clear_column',
      builtInLabel: 'Clear column',
    },
  ]) {
    test(`marks the current custom item in the ${name} like a built-in item`, async() => {
      await useCustomItem(menu, setting, builtInKey);

      if (setting === 'contextMenu') {
        await menu.openContextMenuByKeyboard();
      } else {
        await menu.openDropdownMenuByKeyboard();
      }

      const current = menu.highlightedItem(selector);
      const boxShadow = () => current.evaluate(element => getComputedStyle(element).boxShadow);

      await menu.moveTo(selector, builtInLabel);

      const builtInMark = await boxShadow();

      expect(builtInMark).toContain('inset');

      await menu.moveTo(selector, CUSTOM_LABEL);

      await expect(current).toHaveClass(/\bht-menu__item--custom\b/);
      await expect(current).toHaveAttribute('data-ht-active', /.*/);
      await expect(current).toHaveCSS('box-shadow', builtInMark);
    });
  }
});
