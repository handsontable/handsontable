import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import { PendingChangesImpactPage } from '../fixtures/pages/PendingChangesImpactPage';

// The impact of pending changes (`pendingChanges: { showImpact: true }`): a formula cell that depends on a
// changed cell, and a cell of a `dependsOn` column, show what the change does to them. Bolts is 50 x $2.00 =
// $100.00, the total of the three orders is $300.00, and the status turns `Bulk` above 100 pieces.
test.describe('pending changes impact', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  let grid: PendingChangesImpactPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesImpactPage(page, theme, bundle);
  });

  for (const renderMode of ['always', 'onChange'] as const) {
    test(`a typed quantity shows its impact on the order value, the total and the status (renderMode: ${renderMode})`,
      async({ page }) => {
        await grid.gotoImpact({ renderMode });
        await grid.typeIntoCell(0, 1, '150');

        // The edited cell is a changed cell, not an affected one.
        await expect(grid.cell(0, 1)).toHaveClass(/\bhtPendingCell\b/);
        await expect(grid.cell(0, 1)).not.toHaveClass(/\bhtPendingImpact\b/);

        await expect(grid.impactDelta(0, 3)).toHaveText('↑ $200.00');
        await expect(grid.newValue(0, 3)).toHaveText('$300.00');
        await expect(grid.cell(0, 3)).toHaveClass(/\bhtPendingImpact\b/);
        await expect(grid.cell(0, 3)).not.toHaveClass(/\bhtPendingCell\b/);
        await expect(grid.impactDelta(3, 3)).toHaveText('↑ $200.00');
        await expect(grid.newValue(3, 3)).toHaveText('$500.00');
        await expect(grid.previousValue(0, 4)).toHaveText('Standard');
        await expect(grid.newValue(0, 4)).toHaveText('Bulk');
        // The other orders are not affected.
        await expect(grid.cell(1, 3)).not.toHaveClass(/\bhtPendingImpact\b/);
        await expect(grid.cell(1, 4)).not.toHaveClass(/\bhtPendingImpact\b/);

        expect(await grid.affected()).toEqual([
          { physicalRow: 0, prop: 3, oldValue: 100, newValue: 300 },
          { physicalRow: 0, prop: 4, oldValue: 'Standard', newValue: 'Bulk' },
          { physicalRow: 3, prop: 3, oldValue: 300, newValue: 500 },
        ]);

        // Typing the old quantity back takes every impact off. Enter moved the selection down: a key brings it
        // back, since a second click on the cell would open its editor.
        await page.keyboard.press('ArrowUp');
        await grid.typeIntoSelected('50');
        await expect(grid.cell(0, 1)).not.toHaveClass(/\bhtPendingCell\b/);
        await expect(grid.impactElements()).toHaveCount(0);
        expect(await grid.affected()).toEqual([]);
      });
  }

  test('an affected cell tells its difference in its name and is described as affected', async() => {
    await grid.gotoImpact();
    await grid.typeIntoCell(0, 1, '150');

    // A formula cell tells its formula after its value (the Formulas plugin).
    await expect(grid.cell(0, 3)).toHaveAccessibleName(/^\$300\.00 increased by \$200\.00\s+Formula: =B1\*C1$/);
    await expect(grid.cell(0, 3)).toHaveAccessibleDescription(/\baffected by unsaved changes, read only$/);
    await expect(grid.cell(0, 4)).toHaveAccessibleName('Bulk changed from Standard');
    await expect(grid.cell(0, 1)).toHaveAccessibleDescription(/\bunsaved change$/);
    await expect(grid.cell(1, 3)).not.toHaveAccessibleDescription(/affected/);
  });

  test('a fall shows the down arrow', async() => {
    await grid.gotoImpact();
    await grid.typeIntoCell(1, 1, '20');

    await expect(grid.impactDelta(1, 3)).toHaveText('↓ $150.00');
    await expect(grid.cell(1, 3)).toHaveAccessibleName(/^\$30\.00 decreased by \$150\.00\s+Formula: =B2\*C2$/);
    await expect(grid.previousValue(1, 4)).toHaveText('Bulk');
  });

  test('Save takes the decoration off and keeps the new values; Discard restores the values', async({ page }) => {
    await grid.gotoImpact();
    await grid.typeIntoCell(0, 1, '150');
    await expect(grid.impactDelta(0, 3)).toHaveText('↑ $200.00');

    expect(await grid.commit()).toBe(true);
    await expect(grid.impactElements()).toHaveCount(0);
    await expect(grid.cell(0, 3)).toHaveText('$300.00');
    await expect(grid.cell(3, 3)).toHaveText('$500.00');
    await expect(grid.cell(0, 4)).toHaveText('Bulk');

    await page.keyboard.press('ArrowUp');
    await grid.typeIntoSelected('10');
    await expect(grid.impactDelta(0, 3)).toHaveText('↓ $280.00');

    expect(await grid.discard()).toBe(true);
    await expect(grid.impactElements()).toHaveCount(0);
    await expect(grid.cell(0, 3)).toHaveText('$300.00');
    expect(await grid.affected()).toEqual([]);
  });

  for (const rows of ['auto', 'exact'] as const) {
    test(`the new value stays whole in an 80px column and the difference gives way (rows: ${rows})`, async() => {
      await grid.gotoImpact({ narrow: true, rows });
      await grid.typeIntoCell(0, 1, '150');

      const newValue = grid.newValue(0, 3);
      const delta = grid.impactDelta(0, 3);

      await expect(newValue).toHaveText('$300.00');
      expect(await grid.isFullyVisibleInCell(newValue, 0, 3)).toBe(true);
      expect(await grid.textLineCount(newValue)).toBe(1);
      // The difference is cut with an ellipsis, down to nothing.
      await expect(delta).toHaveCSS('text-overflow', 'ellipsis');
      expect(await grid.textLineCount(delta)).toBeLessThanOrEqual(1);
    });
  }

  test('the dotted marker keeps its border in forced-colors mode', async({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });

    try {
      await grid.gotoImpact();
      await grid.typeIntoCell(0, 1, '150');
      await expect(grid.cell(0, 3)).toHaveClass(/\bhtPendingImpact\b/);

      await expect(grid.marker(0, 3)).toHaveCSS('border-inline-start-style', 'dotted');
      await expect(grid.marker(0, 3)).not.toHaveCSS('border-inline-start-width', '0px');
    } finally {
      // A browser left in forced-colors emulation colored later screenshots; reset it here.
      await page.emulateMedia({ forcedColors: null });
    }
  });
});
