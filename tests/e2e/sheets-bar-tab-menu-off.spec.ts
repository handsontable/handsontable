import { test, expect, THEMES_TAG } from '../fixtures/test';
import { SheetsBarUiPage } from '../fixtures/pages/SheetsBarUiPage';

/**
 * `sheetsBar: { tabMenu: false }` leaves the tabs switching sheets only: no menu from any pointer or
 * keyboard path, no rename on double-click, and no reorder by drag.
 */
test.describe('sheets bar with the tab menu turned off', { tag: THEMES_TAG }, () => {
  test('the active tab is a button marked current that advertises no popup', async({ page, theme, bundle }) => {
    const fixture = new SheetsBarUiPage(page, theme, bundle);

    await fixture.goto({ tabMenu: false });

    await expect(fixture.chevron(0)).toHaveCount(0);
    await expect(fixture.activeTab).toHaveAttribute('role', 'button');
    await expect(fixture.activeTab).toHaveAccessibleName('Sheet 1');
    await expect(fixture.activeTab).toHaveAttribute('aria-current', 'true');
    await expect(fixture.activeTab).not.toHaveAttribute('aria-haspopup');
    await expect(fixture.activeTab).not.toHaveAttribute('aria-expanded');
  });

  test('a click, a right-click and a double-click open no menu and start no rename', async({
    page, theme, bundle,
  }) => {
    const fixture = new SheetsBarUiPage(page, theme, bundle);

    await fixture.goto({ tabMenu: false });
    await fixture.recordContextMenus();

    await fixture.clickNearTabEnd(0, 16);
    await expect(page.getByRole('menu')).toHaveCount(0);

    await fixture.tab(0).click({ button: 'right' });
    await fixture.tab(1).click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await fixture.contextMenusPrevented()).toEqual([true, true]);

    await fixture.label(0).dblclick();
    await expect(fixture.renameInput).toHaveCount(0);
    await expect(fixture.tab(0)).toHaveAttribute('role', 'button');

    expect(await fixture.sheetStates()).toEqual(['Sheet 1*', 'Sheet 2', 'Sheet 3']);
  });

  test('Enter, Space and the keyboard context menu on the focused active tab open no menu, and the arrows still move', async({
    page, theme, bundle,
  }) => {
    const fixture = new SheetsBarUiPage(page, theme, bundle);

    await fixture.goto({ tabMenu: false });
    await fixture.activeTab.focus();

    for (const key of ['Enter', 'Space']) {
      await page.keyboard.press(key);
      await expect(page.getByRole('menu'), key).toHaveCount(0);
      await expect(fixture.tab(0), key).toBeFocused();
    }

    await fixture.raiseKeyboardContextMenu();
    await expect(page.getByRole('menu'), 'Shift+F10').toHaveCount(0);
    await expect(fixture.tab(0)).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(fixture.tab(1)).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(fixture.tab(1)).toHaveAttribute('aria-current', 'true');
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await fixture.sheetStates()).toEqual(['Sheet 1', 'Sheet 2*', 'Sheet 3']);
  });

  test('a drag past the other tabs leaves the order as it was', async({ page, theme, bundle }) => {
    const fixture = new SheetsBarUiPage(page, theme, bundle);

    await fixture.goto({ tabMenu: false });
    await fixture.dragTab(0, 2);

    await expect(fixture.label(0)).toHaveText('Sheet 1');
    await expect(fixture.label(2)).toHaveText('Sheet 3');
    expect(await fixture.sheetStates()).toEqual(['Sheet 1*', 'Sheet 2', 'Sheet 3']);
  });

  test('a click on another tab switches to its sheet', async({ page, theme, bundle }) => {
    const fixture = new SheetsBarUiPage(page, theme, bundle);

    await fixture.goto({ tabMenu: false });
    await fixture.label(2).click();

    await expect(fixture.tab(2)).toHaveAttribute('aria-current', 'true');
    await expect(fixture.tab(0)).not.toHaveAttribute('aria-current');
    await expect(fixture.grid()).toHaveAccessibleName('Sheet 3');
    expect(await fixture.sheetStates()).toEqual(['Sheet 1', 'Sheet 2', 'Sheet 3*']);
  });

  test('a sheet that turns its own tab menu off keeps the gestures off its tab only', async({
    page, theme, bundle,
  }) => {
    const fixture = new SheetsBarUiPage(page, theme, bundle);

    await fixture.goto({ sheetTabMenus: [undefined, false] });
    await fixture.recordContextMenus();

    await expect(fixture.chevron(0)).toHaveCount(1);
    await expect(fixture.chevron(1)).toHaveCount(0);
    await expect(fixture.chevron(2)).toHaveCount(1);

    await fixture.tab(1).click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await fixture.contextMenusPrevented()).toEqual([true]);

    await fixture.label(1).dblclick();
    await expect(fixture.renameInput).toHaveCount(0);

    await fixture.dragTab(1, 2);
    await expect(fixture.label(1)).toHaveText('Sheet 2');
    await expect(fixture.tab(1)).not.toHaveAttribute('aria-haspopup');
    expect(await fixture.sheetStates()).toEqual(['Sheet 1', 'Sheet 2*', 'Sheet 3']);

    await fixture.tab(2).click({ button: 'right' });
    await expect(fixture.openMenu).toBeVisible();
    await expect(fixture.tab(2)).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('Escape');
    await expect(fixture.openMenu).toHaveCount(0);

    await fixture.label(0).dblclick();
    await expect(fixture.renameInput).toHaveCount(1);
  });

  test('a sheet that turns its own tab menu on keeps the gestures on its tab only', async({ page, theme, bundle }) => {
    const fixture = new SheetsBarUiPage(page, theme, bundle);

    await fixture.goto({ tabMenu: false, sheetTabMenus: [undefined, true] });

    await expect(fixture.chevron(0)).toHaveCount(0);
    await expect(fixture.chevron(1)).toHaveCount(1);
    await expect(fixture.chevron(2)).toHaveCount(0);

    await fixture.tab(2).click({ button: 'right' });
    await expect(page.getByRole('menu')).toHaveCount(0);

    await fixture.label(1).click();
    await expect(fixture.tab(1)).toHaveAttribute('aria-current', 'true');
    await expect(fixture.tab(1)).toHaveAttribute('aria-haspopup', 'menu');

    await fixture.dragTab(1, 0);
    await expect(fixture.label(0)).toHaveText('Sheet 2');
    expect(await fixture.sheetStates()).toEqual(['Sheet 2*', 'Sheet 1', 'Sheet 3']);

    await fixture.label(1).click();
    await expect(fixture.tab(1)).toHaveAttribute('aria-current', 'true');
    await expect(fixture.tab(1)).not.toHaveAttribute('aria-haspopup');
  });
});
