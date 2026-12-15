import { test, expect } from '../fixtures/test';
import { FrozenEdgesPage } from '../fixtures/pages/FrozenEdgesPage';

/**
 * A grid row lists the cells it takes from the other tables in `aria-owns`. Assistive technology resolves
 * that list when the attribute is written, so a row or a listed cell that a renderer put into its table
 * again needs the list written again, also when the list itself did not change. A draw that put nothing
 * into a table writes nothing.
 */
test.describe('the cells a grid row owns, after a renderer attached them again', () => {
  let grid: FrozenEdgesPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FrozenEdgesPage(page, theme, bundle);
    await grid.goto('none');
    await grid.watchOwnedLists();
  });

  test('writes the list of every row again when new data and a new height add cells to every row', async() => {
    await grid.replaceDataAndHeight(200, 8, 120);

    const afterUpdate = await grid.ownedListWrites();

    expect(afterUpdate.owners).toBeGreaterThan(0);
    expect(afterUpdate.attached, 'the update put rows or cells into the tables').toBe(afterUpdate.owners);
    expect(afterUpdate.missed).toBe(0);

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
    expect(afterReturn.missed).toBe(0);

    await grid.render();

    expect(await grid.ownedListWrites(), 'a render with nothing changed').toMatchObject({ attached: 0, writes: 0 });
  });

  test('writes nothing when new data of the same shape puts nothing into the tables', async() => {
    await grid.replaceDataAndHeight(200, 5, 120);
    await grid.ownedListWrites();
    await grid.replaceDataAndHeight(200, 5, 120);

    expect(await grid.ownedListWrites()).toMatchObject({ attached: 0, missed: 0, writes: 0 });
  });

  test('writes the list of every row again when a height takes the header tables out of their rails', async() => {
    await grid.updateSettings({ height: 120 });

    const afterHeight = await grid.ownedListWrites();

    expect(afterHeight.owners).toBeGreaterThan(0);
    expect(afterHeight.attached, 'the header tables were put into the grid again').toBe(afterHeight.owners);
    expect(afterHeight.missed).toBe(0);

    await grid.render();

    expect(await grid.ownedListWrites(), 'a render with nothing changed').toMatchObject({ attached: 0, writes: 0 });

    await grid.updateSettings({ height: 'auto' });

    const afterNoHeight = await grid.ownedListWrites();

    expect(afterNoHeight.owners).toBeGreaterThan(0);
    expect(afterNoHeight.attached, 'the header tables went back into their rails').toBe(afterNoHeight.owners);
    expect(afterNoHeight.missed).toBe(0);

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
    expect(afterLoad.missed).toBe(0);
  });
});
