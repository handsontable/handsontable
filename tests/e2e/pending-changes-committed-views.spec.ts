import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { PendingChangesCommittedViewsPage } from '../fixtures/pages/PendingChangesCommittedViewsPage';

const PENDING = /\bhtPendingCell\b/;

/**
 * PendingChanges, stage 3: while an edit is pending, the sort, the filter and the summary row use the
 * committed values, so a row does not jump or vanish under the user's hands. `commit()` applies the
 * filter and the sort once on the new values, and only when a committed cell is in a column they use;
 * `discard()` applies nothing. Edits are typed with real key presses and sorts are real header clicks.
 * The fixture holds Alpha 30, Bravo 10, Charlie 20 (physical rows 0-2) and a pinned total row (3).
 */
test.describe('pending changes and the views over committed values', { tag: CROSS_BROWSER_TAG }, () => {
  test.describe('a sorted column', () => {
    test('an edit that a re-sort would move keeps its row until commit, then the row moves', async({
      page, theme, bundle,
    }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto();
      await grid.clickSortLabel(1, 'ascending');
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

      // Bravo (physical row 1) is on visual row 0: 10 → 40 would sort it last.
      await grid.typeIntoCell(0, 1, '40');
      await grid.expectPendingQty(1, 40);
      await expect(grid.cell(0, 1)).toHaveClass(PENDING);
      expect(await grid.value(0, 1)).toBe(40);
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

      // Sorting again during the session uses the committed values: descending is Alpha, Charlie, Bravo,
      // with Bravo's pending 40 last.
      await grid.clickSortLabel(1, 'descending');
      expect(await grid.names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
      expect(await grid.value(2, 1)).toBe(40);
      await expect(grid.cell(2, 1)).toHaveClass(PENDING);

      expect(await grid.commit()).toBe(true);

      expect(await grid.names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
      await expect(grid.sortLabel(1)).toHaveClass(/\bdescending\b/);
      await expect(grid.cell(0, 1)).not.toHaveClass(PENDING);
      expect(await grid.appValue(1, 'qty')).toBe(40);
    });

    test('with reapplyViewOnCommit: false the row stays where it is after commit', async({
      page, theme, bundle,
    }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto({ reapplyViewOnCommit: false });
      await grid.clickSortLabel(1, 'ascending');

      await grid.typeIntoCell(0, 1, '40');
      await grid.expectPendingQty(1, 40);
      await expect(grid.cell(0, 1)).toHaveClass(PENDING);

      const passesBefore = await grid.viewPasses();

      expect(await grid.commit()).toBe(true);

      expect(await grid.appValue(1, 'qty')).toBe(40);
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);
      expect(await grid.value(0, 1)).toBe(40);
      expect(await grid.viewPasses()).toEqual(passesBefore);
      await expect(grid.sortLabel(1)).toHaveClass(/\bascending\b/);
    });

    test('an edit in a column that is not sorted applies no sort on commit', async({ page, theme, bundle }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      // A `text` total keeps the summary write out of the pending layer, so the commit holds the `name`
      // edit alone. The default `numeric` total is covered in the ColumnSummary block below.
      await grid.goto({ totalType: 'text' });
      await grid.clickSortLabel(1, 'ascending');

      // Bravo's name, on visual row 0. The sort is by `qty`, so the commit has nothing to re-sort.
      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect.poll(() => grid.pendingCells())
        .toEqual([{ physicalRow: 1, prop: 'name', oldValue: 'Bravo', newValue: 'Zulu' }]);

      const passesBefore = await grid.viewPasses();

      expect(await grid.commit()).toBe(true);

      expect(await grid.appValue(1, 'name')).toBe('Zulu');
      expect(await grid.names()).toEqual(['Zulu', 'Charlie', 'Alpha']);
      expect(await grid.viewPasses()).toEqual(passesBefore);
    });

    test('a commit that sorts again keeps the selection on the record the user selected', async({
      page, theme, bundle,
    }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto();
      await grid.clickSortLabel(1, 'ascending');
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

      // Bravo (visual row 0) 10 → 40 sorts last on commit; Enter moves the selection to Charlie's `qty`.
      await grid.typeIntoCell(0, 1, '40');
      await grid.expectPendingQty(1, 40);
      expect(await grid.highlight()).toEqual({ row: 1, col: 1 });

      expect(await grid.commit()).toBe(true);

      expect(await grid.names()).toEqual(['Charlie', 'Alpha', 'Bravo']);
      // Charlie moved to visual row 0, and the selection moved with it.
      expect(await grid.highlight()).toEqual({ row: 0, col: 1 });
    });
  });

  test.describe('a filtered column', () => {
    test('a visible row whose edit fails the condition stays visible until commit, then hides', async({
      page, theme, bundle,
    }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto();
      await grid.filterQtyGreaterThan(15);
      expect(await grid.names()).toEqual(['Alpha', 'Charlie']);

      // Charlie (physical row 2) is on visual row 1: 20 → 5 fails "greater than 15".
      await grid.typeIntoCell(1, 1, '5');
      await grid.expectPendingQty(2, 5);
      await expect(grid.cell(1, 1)).toHaveClass(PENDING);
      expect(await grid.value(1, 1)).toBe(5);
      expect(await grid.names()).toEqual(['Alpha', 'Charlie']);

      expect(await grid.commit()).toBe(true);

      expect(await grid.names()).toEqual(['Alpha']);
      expect(await grid.appValue(2, 'qty')).toBe(5);
    });

    test('a commit that filters again leaves the selected cell where the user left it', async({
      page, theme, bundle,
    }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto({ totalType: 'text' });
      await grid.filterQtyGreaterThan(15);

      // Alpha (visual row 0) 30 → 35 still passes, so every row stays where it is; Enter moves the
      // selection to Charlie's `qty` on visual row 1.
      await grid.typeIntoCell(0, 1, '35');
      await grid.expectPendingQty(0, 35);
      expect(await grid.highlight()).toEqual({ row: 1, col: 1 });

      expect(await grid.commit()).toBe(true);

      expect(await grid.viewPasses()).toEqual(['filter', 'filter']);
      expect(await grid.names()).toEqual(['Alpha', 'Charlie']);
      expect(await grid.highlight()).toEqual({ row: 1, col: 1 });
    });
  });

  test.describe('a ColumnSummary total', () => {
    test('a text total shows the committed sum until commit, then the new one', async({ page, theme, bundle }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto({ totalType: 'text' });
      await expect(grid.totalCell()).toHaveText('60');
      await expect(grid.totalCell()).not.toHaveClass(PENDING);

      // Alpha: 30 → 100.
      await grid.typeIntoCell(0, 1, '100');
      await grid.expectPendingQty(0, 100);
      await expect(grid.totalCell()).toHaveText('60');
      await expect(grid.totalCell()).not.toHaveClass(PENDING);

      expect(await grid.commit()).toBe(true);

      await expect(grid.totalCell()).toHaveText('130');
      await expect(grid.totalCell()).not.toHaveClass(PENDING);
      expect(await grid.appValue(3, 'qty')).toBe(130);
      expect(await grid.pendingCells()).toEqual([]);
    });

    test('a numeric total shows the committed sum until commit and is never pending', async({
      page, theme, bundle,
    }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto();
      await expect(grid.totalCell()).toHaveText('60');
      expect(await grid.appValue(3, 'qty')).toBe(60);
      expect(await grid.pendingCells()).toEqual([]);
      await expect(grid.totalCell()).not.toHaveClass(PENDING);

      // Alpha: 30 → 100.
      await grid.typeIntoCell(0, 1, '100');
      await expect.poll(() => grid.pendingCells())
        .toEqual([{ physicalRow: 0, prop: 'qty', oldValue: 30, newValue: 100 }]);
      await expect(grid.totalCell()).toHaveText('60');

      expect(await grid.commit()).toBe(true);

      await expect(grid.totalCell()).toHaveText('130');
      expect(await grid.appValue(3, 'qty')).toBe(130);
      await expect(grid.totalCell()).not.toHaveClass(PENDING);
      expect(await grid.pendingCells()).toEqual([]);
    });

    test('a numeric total does not make a commit of an unsorted column sort again', async({
      page, theme, bundle,
    }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto();
      await grid.clickSortLabel(1, 'ascending');
      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect.poll(() => grid.pendingCells())
        .toContainEqual({ physicalRow: 1, prop: 'name', oldValue: 'Bravo', newValue: 'Zulu' });

      const passesBefore = await grid.viewPasses();

      expect(await grid.commit()).toBe(true);

      expect(await grid.viewPasses()).toEqual(passesBefore);
    });

    test('discard() keeps a numeric total on the committed sum', async({ page, theme, bundle }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto();
      await grid.typeIntoCell(0, 1, '100');
      await grid.expectPendingQty(0, 100);

      expect(await grid.discard()).toBe(true);

      await expect(grid.totalCell()).toHaveText('60');
      expect(await grid.appValue(3, 'qty')).toBe(60);
    });
  });

  test.describe('discard()', () => {
    test('leaves the order, the visible rows and the total as they were', async({ page, theme, bundle }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto({ totalType: 'text' });
      await grid.filterQtyGreaterThan(5);
      await grid.clickSortLabel(1, 'ascending');
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

      // Bravo 10 → 40 would sort last, Charlie 20 → 1 would fail the filter. Enter after the first edit
      // moved the selection to visual row 1, and the click lands on that other cell, so it is no double
      // click.
      await grid.typeIntoCell(0, 1, '40');
      await grid.expectPendingQty(1, 40);
      await grid.typeIntoCell(1, 1, '1');
      await grid.expectPendingQty(2, 1);
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

      const passesBefore = await grid.viewPasses();

      expect(await grid.discard()).toBe(true);

      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);
      expect(await grid.value(0, 1)).toBe(10);
      expect(await grid.value(1, 1)).toBe(20);
      await expect(grid.cell(0, 1)).not.toHaveClass(PENDING);
      await expect(grid.cell(1, 1)).not.toHaveClass(PENDING);
      await expect(grid.totalCell()).toHaveText('60');
      expect(await grid.viewPasses()).toEqual(passesBefore);
      expect(await grid.afterChangeSources()).toEqual([]);
    });
  });
});
