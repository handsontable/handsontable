import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { TreegridWrapperPage } from '../fixtures/pages/TreegridWrapperPage';

/**
 * The grid's root element holds one element with the tables, and that element is the `treegrid`. The
 * editors attach to the root beside it, so an editor's field is never a child of the `treegrid`, which
 * may own only rows. The element is a plain box: the overlay rails are positioned against the root and
 * the clones are sticky inside their rails.
 */
test.describe('the treegrid sits on a wrapper of the tables', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: TreegridWrapperPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new TreegridWrapperPage(page, theme, bundle);
  });

  test('one treegrid, which is not the root and holds every table and row', async() => {
    await grid.goto();

    await expect(grid.treegrids).toHaveCount(1);
    await expect(grid.treegrids).toHaveAttribute('data-testid', 'grid-tables');
    expect(await grid.rootGridTreeAttributes()).toEqual([]);
    expect(await grid.wrapperGridTreeAttributes()).toEqual([
      'role', 'aria-rowcount', 'aria-colcount', 'aria-multiselectable',
    ]);

    const placement = await grid.tablesPlacement();

    expect(placement.tables).toBeGreaterThan(1);
    expect(placement.rows).toBeGreaterThan(1);
    expect(placement).toMatchObject({
      tablesOutsideWrapper: 0,
      rowsOutsideWrapper: 0,
      overlayRootsOutsideWrapper: 0,
      masterParentIsWrapper: true,
    });
  });

  test('the wrapper is a plain box', async() => {
    await grid.goto();

    expect(await grid.wrapperBox()).toEqual({
      position: 'static',
      overflowX: 'visible',
      overflowY: 'visible',
      transform: 'none',
      contain: 'none',
      display: 'block',
    });
  });

  [
    { name: 'text', column: 0, tagName: 'TEXTAREA' },
    { name: 'select', column: 1, tagName: 'SELECT' },
    { name: 'multiselect', column: 2, tagName: 'INPUT' },
  ].forEach(({ name, column, tagName }) => {
    test(`the field of an open ${name} editor has the focus outside the treegrid`, async() => {
      await grid.goto();
      await grid.openEditor(2, column);

      await expect.poll(() => grid.focusedElement()).toEqual({
        tagName,
        insideRoot: true,
        insideTreegrid: false,
        isRoot: false,
        isTreegrid: false,
      });
      await expect(grid.treegrids).toHaveCount(1);
    });
  });

  test('the accessible name of ariaLabel is on the treegrid', async() => {
    await grid.goto();
    await grid.rebuild({ ariaLabel: 'Orders' });

    await expect(grid.treegridNamed('Orders')).toHaveAttribute('data-testid', 'grid-tables');
    expect(await grid.rootGridTreeAttributes()).toEqual([]);
    expect(await grid.wrapperGridTreeAttributes()).toContain('aria-label');
  });

  test('the accessible name of ariaLabelledby is on the treegrid', async() => {
    await grid.goto();
    await grid.rebuild({ ariaLabelledby: 'grid-title' });

    await expect(grid.treegridNamed('Orders by region')).toHaveAttribute('data-testid', 'grid-tables');
    expect(await grid.rootGridTreeAttributes()).toEqual([]);
    expect(await grid.wrapperGridTreeAttributes()).toContain('aria-labelledby');
  });

  test('ariaTags turned off leaves the wrapper in place with no role', async() => {
    await grid.goto();
    await grid.rebuild({ ariaTags: false, ariaLabel: 'Orders' });

    await expect(grid.tablesWrapper).toHaveCount(1);
    await expect(grid.treegrids).toHaveCount(0);
    expect(await grid.rootGridTreeAttributes()).toEqual([]);
    expect(await grid.wrapperGridTreeAttributes()).toEqual([]);
    expect(await grid.tablesPlacement()).toMatchObject({
      tablesOutsideWrapper: 0,
      overlayRootsOutsideWrapper: 0,
      masterParentIsWrapper: true,
    });
  });

  test('Tab from the control before the grid enters through the treegrid', async({ page }) => {
    await grid.goto();
    await grid.beforeGridButton.focus();

    await expect(page.locator('[data-ht-focus-source="tab_from_above"][tabindex="0"]'))
      .toHaveAttribute('data-testid', 'grid-tables');
    await expect(grid.root).not.toHaveAttribute('tabindex');

    await page.keyboard.press('Tab');

    await expect.poll(() => grid.focusedElement()).toEqual({
      tagName: 'TD',
      insideRoot: true,
      insideTreegrid: true,
      isRoot: false,
      isTreegrid: false,
    });
  });

  test('a focus no key press brought stays on the treegrid until a key enters the grid', async({ page }) => {
    await grid.goto();
    await grid.beforeGridButton.focus();
    await grid.tablesWrapper.focus();

    expect(await grid.focusedElement()).toMatchObject({ isTreegrid: true, isRoot: false });

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.focusedElement()).toMatchObject({
      tagName: 'TD',
      insideTreegrid: true,
      isTreegrid: false,
    });
  });

  test('a window-scrolled grid keeps its clones pinned to the viewport', async() => {
    await grid.goto('window');

    const placement = await grid.tablesPlacement();

    expect(placement.rails).toBeGreaterThan(0);
    expect(placement).toMatchObject({
      tablesOutsideWrapper: 0,
      overlayRootsOutsideWrapper: 0,
      railsOutsideWrapper: 0,
      masterParentIsWrapper: true,
    });

    await grid.scrollWindowTo(0, 1500);
    await expect.poll(() => grid.pinnedClones()).toMatchObject({ topCloneTop: 0 });

    await grid.scrollWindowTo(900, 1500);
    await expect.poll(() => grid.pinnedClones()).toMatchObject({ topCloneTop: 0, startCloneInlineStart: 0 });

    expect(await grid.tablesPlacement()).toMatchObject({
      tablesOutsideWrapper: 0,
      overlayRootsOutsideWrapper: 0,
      railsOutsideWrapper: 0,
      masterParentIsWrapper: true,
    });
  });

  test('every table stays in the wrapper when the clones leave their rails and after a scroll', async() => {
    await grid.goto('window');
    await grid.updateSettings({ height: 300, width: 600 });

    await expect.poll(() => grid.tablesPlacement()).toMatchObject({
      rails: 0,
      tablesOutsideWrapper: 0,
      overlayRootsOutsideWrapper: 0,
      masterParentIsWrapper: true,
    });

    await grid.scrollHolderTo(2000);

    const placement = await grid.tablesPlacement();

    expect(placement.tables).toBeGreaterThan(1);
    expect(placement).toMatchObject({
      tablesOutsideWrapper: 0,
      rowsOutsideWrapper: 0,
      overlayRootsOutsideWrapper: 0,
      masterParentIsWrapper: true,
    });
    await expect(grid.treegrids).toHaveCount(1);
  });
});
