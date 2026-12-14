import { test, expect } from '../fixtures/test';
import { CellTypeOverColumnTypePage, type CellTypeGridName } from '../fixtures/pages/CellTypeOverColumnTypePage';

/**
 * The two ways a cell gets its own `type` inside a typed column: the `cell` option at construction,
 * and `setCellMeta()` afterwards.
 */
const GRIDS: { grid: CellTypeGridName; how: string }[] = [
  { grid: 'option', how: 'the cell option' },
  { grid: 'runtime', how: 'setCellMeta()' },
];

/**
 * A `type: 'text'` cell inside a `type: 'date'` column used to keep the date type's `valueFormatter`
 * and validators, so a header label in the first row rendered as `#bad-value#`. The cell's own type
 * must drop them, while the rest of the column keeps rendering formatted dates.
 */
test.describe('A text cell inside a date column', () => {
  for (const { grid, how } of GRIDS) {
    test(`shows its own text and the column keeps formatting dates — ${how}`, async({ page, theme, bundle }) => {
      const fixture = new CellTypeOverColumnTypePage(page, theme, bundle);

      await fixture.goto();

      await expect(fixture.cell(grid, 0, 0)).toHaveText('Last check date');
      await expect(fixture.cell(grid, 0, 0)).not.toHaveClass(/\bhtInvalid\b/);
      await expect(fixture.cell(grid, 1, 0)).toHaveText('01/15/2026');
    });
  }
});
