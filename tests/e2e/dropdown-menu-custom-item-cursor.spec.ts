import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuGridPage } from '../fixtures/pages/DropdownMenuGridPage';

/**
 * An item with a custom `renderer` draws its own content, so the menu does not show the pointer over it: the
 * rule `cursor: auto` on `htCustomMenuRenderer` (`_dropdown-menu.scss`). It moved out of `_filters.scss` when the
 * Filters controls left the menu rows, and an item a user renders kept the pointer over the gaps without it.
 */
test.describe('column menu: an item with a custom renderer', { tag: THEMES_TAG }, () => {
  test('shows the default cursor, while a plain item shows the pointer', async({ page, theme, bundle }) => {
    const grid = new DropdownMenuGridPage(page, theme, bundle);

    await grid.goto();
    await grid.buildGridWith(async() => {
      const win = window as unknown as { buildGrid(settings: unknown): Promise<void> };

      await win.buildGrid({
        data: [['A1', 'B1'], ['A2', 'B2']],
        colHeaders: true,
        dropdownMenu: [
          'col_left',
          {
            key: 'custom',
            renderer(_hot: unknown, wrapper: HTMLElement) {
              const span = wrapper.ownerDocument.createElement('span');

              span.textContent = 'Custom content';

              return span;
            },
          },
        ],
      });
    });
    await grid.openColumnMenuWithKeyboard(0, 0);

    const cursors = await page.evaluate(() => {
      const menu = document.querySelector('.htDropdownMenu');
      const custom = menu?.querySelector('.htCustomMenuRenderer');
      const plain = Array.from(menu?.querySelectorAll('.htCustomMenuRenderer ~ *, :not(.htCustomMenuRenderer)') ?? [])
        .find(element => element.textContent?.trim() === 'Insert column left' &&
          (element.tagName === 'TD' || element.tagName === 'LI'));

      return {
        custom: custom ? getComputedStyle(custom).cursor : null,
        plain: plain ? getComputedStyle(plain).cursor : null,
      };
    });

    expect(cursors).toEqual({ custom: 'auto', plain: 'pointer' });
  });
});
