import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { FrozenEdgesPage } from '../fixtures/pages/FrozenEdgesPage';

/**
 * A grid row lists the cells it takes from the other tables in `aria-owns`. WebKit resolves that list when
 * the attribute is written, so there a row or a listed cell that a renderer put into its table again needs
 * the list written again, also when the list itself did not change. Chromium and Firefox need no second
 * write, and get none: a list is written there only when it changed. In every engine a draw that put
 * nothing into a table writes nothing.
 */
test.describe('the cells a grid row owns, after a renderer attached them again', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: FrozenEdgesPage;
  let rewritesAttached: boolean;

  test.beforeEach(async({ page, theme, bundle, browserName }) => {
    grid = new FrozenEdgesPage(page, theme, bundle);
    rewritesAttached = browserName === 'webkit';
    await grid.goto('none');
    await grid.watchOwnedLists();
  });

  /**
   * Checks the writes after a step that put rows or cells into the tables with their lists unchanged:
   * WebKit gets every such list again, the other engines get no list that did not change.
   *
   * @param counts The counts `ownedListWrites()` read after the step.
   */
  function expectWritesOfAttachedRows(counts: { missed: number, rewrites: number }): void {
    if (rewritesAttached) {
      expect(counts.missed, 'every attached row got its list again').toBe(0);
    } else {
      expect(counts.rewrites, 'no list was written again with the value it had').toBe(0);
    }
  }

  test('writes no list again on a wheel over the rows, except in WebKit', async() => {
    await grid.replaceDataAndHeight(2000, 5, 300);
    await grid.ownedListWrites();
    await grid.wheelRows(10, 100);

    const afterWheel = await grid.ownedListWrites();

    expect(afterWheel.attached, 'the wheel rotated rows that own cells').toBeGreaterThan(0);
    expect(afterWheel.rewrites > 0, 'only WebKit gets a list it already had').toBe(rewritesAttached);
    expectWritesOfAttachedRows(afterWheel);
  });

  test('writes the list of every row again when new data and a new height add cells to every row', async() => {
    await grid.replaceDataAndHeight(200, 8, 120);

    const afterUpdate = await grid.ownedListWrites();

    expect(afterUpdate.owners).toBeGreaterThan(0);
    expect(afterUpdate.attached, 'the update put rows or cells into the tables').toBe(afterUpdate.owners);
    expectWritesOfAttachedRows(afterUpdate);

    await grid.render();

    expect(await grid.ownedListWrites(), 'a render with nothing changed').toMatchObject({ attached: 0, writes: 0 });
  });

  test('writes the list of a row again when the rows come back after a jump away', async() => {
    await grid.replaceDataAndHeight(200, 5, 120);
    await grid.selectCell(120, 2);
    await expect.poll(() => grid.focused()).toMatchObject({ text: 'C121' });
    await grid.ownedListWrites();

    await grid.selectCell(2, 2);
    await expect.poll(() => grid.focused()).toMatchObject({ text: 'C3' });

    const afterReturn = await grid.ownedListWrites();

    expect(afterReturn.attached, 'the jump back put rows into the tables').toBeGreaterThan(0);
    expectWritesOfAttachedRows(afterReturn);

    await grid.render();

    expect(await grid.ownedListWrites(), 'a render with nothing changed').toMatchObject({ attached: 0, writes: 0 });
  });

  test('writes nothing when new data of the same shape puts nothing into the tables', async() => {
    await grid.replaceDataAndHeight(200, 5, 120);
    await grid.ownedListWrites();
    await grid.replaceDataAndHeight(200, 5, 120);

    expect(await grid.ownedListWrites()).toMatchObject({ attached: 0, missed: 0, writes: 0, rewrites: 0 });
  });

  test('writes the list of every row again when a height takes the header tables out of their rails', async() => {
    await grid.updateSettings({ height: 120 });

    const afterHeight = await grid.ownedListWrites();

    expect(afterHeight.owners).toBeGreaterThan(0);
    expect(afterHeight.attached, 'the header tables were put into the grid again').toBe(afterHeight.owners);
    expectWritesOfAttachedRows(afterHeight);

    await grid.render();

    expect(await grid.ownedListWrites(), 'a render with nothing changed').toMatchObject({ attached: 0, writes: 0 });

    await grid.updateSettings({ height: 'auto' });

    const afterNoHeight = await grid.ownedListWrites();

    expect(afterNoHeight.owners).toBeGreaterThan(0);
    expect(afterNoHeight.attached, 'the header tables went back into their rails').toBe(afterNoHeight.owners);
    expectWritesOfAttachedRows(afterNoHeight);

    await grid.render();

    expect(await grid.ownedListWrites(), 'a render with nothing changed').toMatchObject({ attached: 0, writes: 0 });
  });

  test('writes the list again after a load of fewer rows and a load of more', async() => {
    await grid.replaceDataAndHeight(200, 5, 120);
    await grid.loadData([['a', 'b', 'c', 'd', 'e'], ['f', 'g', 'h', 'i', 'j']]);
    await grid.ownedListWrites();
    await grid.replaceDataAndHeight(200, 5, 120);

    const afterLoad = await grid.ownedListWrites();

    expect(afterLoad.attached, 'the load put rows into the tables').toBeGreaterThan(0);
    expectWritesOfAttachedRows(afterLoad);
  });
});
