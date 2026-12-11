import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PendingChangesDecorationPage } from '../fixtures/pages/PendingChangesDecorationPage';

/**
 * PendingChanges, stage 2: a cell edited from the keyboard is drawn as pending (`htPendingCell`, an
 * inline-start bar that forced colors keep), is described as an unsaved change, shows its committed value
 * crossed out with `showPrevious`, and `commit()` and `discard()` take the decoration off and say so in the
 * polite live region. The colors come from the theme, so the spec runs on every theme leg.
 */
test.describe('pending changes decoration', { tag: THEMES_TAG }, () => {
  let grid: PendingChangesDecorationPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesDecorationPage(page, theme, bundle);
  });

  test('a cell edited from the keyboard is drawn and described as an unsaved change', async() => {
    await grid.gotoWith();
    await grid.typeIntoCell(0, 0, 'Zulu');

    const cell = grid.cell(0, 0);

    await expect(cell).toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.marker(0, 0)).toHaveCount(1);
    await expect(grid.marker(0, 0)).toHaveAttribute('aria-hidden', 'true');
    // Without `showPrevious` the name is the value alone; the state is in the description.
    await expect(cell).toHaveAccessibleName('Zulu');
    await expect(cell).toHaveAccessibleDescription(/\bunsaved change$/);
    // The cell the edit did not touch stays plain.
    await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.cell(1, 0)).not.toHaveAccessibleDescription(/unsaved change/);
  });

  test('commit() takes the decoration off and announces the saved changes', async() => {
    // `onChange` repaints only the cells marked as changed, so this is the mode where a commit that
    // forgot to mark its cells would leave the decoration on a value that did not change.
    await grid.gotoWith({ renderMode: 'onChange' });
    await grid.typeIntoCell(0, 0, 'Zulu');
    await grid.typeIntoCell(2, 0, 'Yankee');
    await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.cell(2, 0)).toHaveClass(/\bhtPendingCell\b/);

    expect(await grid.commit()).toBe(true);

    for (const row of [0, 2]) {
      await expect(grid.cell(row, 0)).not.toHaveClass(/\bhtPendingCell\b/);
      await expect(grid.marker(row, 0)).toHaveCount(0);
      await expect(grid.cell(row, 0)).not.toHaveAccessibleDescription(/unsaved change/);
    }

    await expect(grid.cell(0, 0)).toHaveText('Zulu');
    await expect(grid.politeAnnouncer()).toHaveText('2 changes saved');
  });

  test('commit() of one change announces it in the singular', async() => {
    await grid.gotoWith();
    await grid.typeIntoCell(0, 0, 'Zulu');
    await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);

    expect(await grid.commit()).toBe(true);

    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.politeAnnouncer()).toHaveText('1 change saved');
  });

  test('discard() puts the old value back, takes the decoration off and announces it', async() => {
    await grid.gotoWith({ showPrevious: true });
    await grid.typeIntoCell(0, 0, 'Zulu');
    await expect(grid.previousValue(0, 0)).toHaveText('Alpha');

    expect(await grid.discard()).toBe(true);

    const cell = grid.cell(0, 0);

    await expect(cell).toHaveText('Alpha');
    await expect(cell).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.marker(0, 0)).toHaveCount(0);
    await expect(grid.previousValue(0, 0)).toHaveCount(0);
    await expect(cell).toHaveAccessibleName('Alpha');
    await expect(grid.politeAnnouncer()).toHaveText('Changes discarded');
  });

  test('showPrevious crosses out the old value and puts it in the accessible name', async() => {
    await grid.gotoWith({ showPrevious: true });
    await grid.typeIntoCell(0, 0, 'Zulu');

    const cell = grid.cell(0, 0);
    const previous = grid.previousValue(0, 0);

    await expect(cell).toHaveClass(/\bhtPendingCell\b/);
    await expect(previous).toBeVisible();
    await expect(previous).toHaveText('Alpha');
    await expect(previous).toHaveAttribute('aria-hidden', 'true');
    await expect(previous).toHaveCSS('text-decoration-line', 'line-through');
    await expect(grid.newValue(0, 0)).toHaveText('Zulu');
    // The old value is heard once, as words, after the new one; the `<del>` itself is hidden.
    await expect(cell).toHaveAccessibleName('Zulu changed from Alpha');
    await expect(cell).toHaveAccessibleDescription(/\bunsaved change$/);
  });

  test('the new value keeps the edge of the unchanged values, and the old value sits on its inner side', async() => {
    await grid.gotoWith({ showPrevious: true });
    // A text cell (aligned to its start) and a numeric one (aligned to its end), each next to an unchanged
    // cell of its column.
    await grid.typeIntoCell(0, 0, 'Zulu');
    await grid.typeIntoCell(0, 1, '7');
    await expect(grid.previousValue(0, 1)).toBeVisible();

    const text = await grid.valueEdgesBeside(0, 0, 1);
    const number = await grid.valueEdgesBeside(0, 1, 1);
    const textPrevious = await grid.previousValue(0, 0).boundingBox();
    const numberPrevious = await grid.previousValue(0, 1).boundingBox();

    expect(Math.abs(text.pending.left - text.reference.left)).toBeLessThanOrEqual(1);
    expect(textPrevious!.x).toBeGreaterThan(text.pending.right);
    expect(Math.abs(number.pending.right - number.reference.right)).toBeLessThanOrEqual(1);
    expect(numberPrevious!.x + numberPrevious!.width).toBeLessThan(number.pending.left);
  });

  for (const rows of ['auto', 'exact'] as const) {
    test(`showPrevious keeps a short new value whole in a narrow numeric column (rows: ${rows})`, async() => {
      await grid.gotoWith({ showPrevious: true, rows });
      // Column 2 is 130px wide and its committed value is `$1,234,567.89`.
      await grid.typeIntoCell(0, 2, '5');

      const cell = grid.cell(0, 2);
      const previous = grid.previousValue(0, 2);
      const newValue = grid.newValue(0, 2);

      await expect(cell).toHaveClass(/\bhtPendingCell\b/);
      await expect(newValue).toHaveText('$5.00');
      await expect(previous).toHaveText('$1,234,567.89');
      await expect(previous).toBeVisible();
      await expect(cell).toHaveAccessibleName('$5.00 changed from $1,234,567.89');
      // The new value is drawn whole inside the cell; the old one gives way, cut with an ellipsis.
      expect(await grid.isFullyVisibleInCell(newValue, 0, 2)).toBe(true);
      expect(await grid.textLineCount(newValue)).toBe(1);
      expect(await grid.textLineCount(previous)).toBe(1);
      await expect(previous).toHaveCSS('text-overflow', 'ellipsis');
      // Both values sit on one line: the old one is level with the new one, not pushed above it.
      const [previousBox, newBox] = await Promise.all([previous.boundingBox(), newValue.boundingBox()]);

      expect(previousBox!.y).toBe(newBox!.y);
      expect(previousBox!.x + previousBox!.width).toBeLessThanOrEqual(newBox!.x);
    });
  }

  for (const rows of ['auto', 'exact'] as const) {
    test(`showPrevious never breaks a short number in an 80px column (rows: ${rows})`, async() => {
      await grid.gotoWith({ showPrevious: true, rows });
      // Column 1 is 80px wide; its committed value is `1`. With `horizon`'s padding, room kept back for the
      // old value broke the new `15` into `1` over `5`.
      await grid.typeIntoCell(0, 1, '15');

      const newValue = grid.newValue(0, 1);

      await expect(grid.cell(0, 1)).toHaveClass(/\bhtPendingCell\b/);
      await expect(newValue).toHaveText('15');
      expect(await grid.textLineCount(newValue)).toBe(1);
      expect(await grid.isFullyVisibleInCell(newValue, 0, 1)).toBe(true);
    });
  }

  test('the pending colors resolve from the theme engine in light and dark', async() => {
    const foregrounds: string[] = [];

    for (const scheme of ['light', 'dark'] as const) {
      await grid.gotoWith({ engine: true, scheme });
      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);

      const colors = await grid.colors(0, 0);

      // The engine defined the pending tokens, so the stylesheet did not fall back.
      expect(colors.pendingBackgroundVariable, scheme).not.toBe('');
      expect(colors.pendingForegroundVariable, scheme).not.toBe('');
      expect(colors.pendingMarkerVariable, scheme).not.toBe('');
      // The background is the theme's `pendingCellBackgroundColor` token.
      expect(colors.background, scheme).toBe(await grid.backgroundToken());
      // The text and the bar are aliases of `foregroundColor` and `accentColor`.
      expect(colors.color, scheme).toBe(colors.foregroundVariable);
      expect(colors.marker, scheme).toBe(colors.accentVariable);
      expect(colors.markerWidth, scheme).toBe('3px');
      foregrounds.push(colors.color);
    }

    // `colorScheme` reached the alias: the dark text is not the light text.
    expect(foregrounds[1]).not.toBe(foregrounds[0]);
  });

  test('the marker keeps its border in forced-colors mode', async({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });

    try {
      await grid.gotoWith({ showPrevious: true });
      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);

      const colors = await grid.colors(0, 0);

      expect(colors.markerWidth).not.toBe('0px');
      await expect(grid.marker(0, 0)).toHaveCSS('border-inline-start-style', 'solid');
      await expect(grid.previousValue(0, 0)).toHaveCSS('text-decoration-line', 'line-through');
    } finally {
      // A browser left in forced-colors emulation colored later screenshots; reset it here.
      await page.emulateMedia({ forcedColors: null });
    }
  });
  test('a checkbox keeps its place while its cell is pending and while its row is marked', async() => {
    await grid.gotoWith();
    await grid.addCheckboxColumn();

    const [plain] = await grid.checkboxInsets([0], 3);

    // The checkbox renderer's box is the cell's only child, and its inline-start gap comes from
    // `:last-child`: a marker appended after it took the gap away and moved the box toward the cell edge.
    await grid.checkbox(0, 3).click();
    await expect(grid.cell(0, 3)).toHaveClass(/\bhtPendingCell\b/);
    await expect.poll(() => grid.checkboxInsets([0, 2], 3)).toEqual([plain, plain]);

    // Unchecked again, the cell holds its committed value and is drawn plain.
    await grid.checkbox(0, 3).click();
    await expect(grid.cell(0, 3)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect.poll(() => grid.checkboxInsets([0], 3)).toEqual([plain]);

    // A row marked for removal appends its strike line and its marker after the box too.
    await grid.page.evaluate(() => (window as unknown as { hot: { alter(action: string, index: number): void } })
      .hot.alter('remove_row', 1));
    await expect(grid.cell(1, 3)).toHaveClass(/\bhtPendingRemoved\b/);
    await expect.poll(() => grid.checkboxInsets([1, 2], 3)).toEqual([plain, plain]);
  });

  test('a checkbox keeps its place in a row with an exact height', async() => {
    await grid.gotoWith({ rows: 'exact' });
    await grid.addCheckboxColumn();

    // An exact-height row keeps the cell's nodes in a clipping wrapper, the marker included, so the box is
    // not a child of the cell there.
    await expect(grid.cell(0, 3).locator('.htCellClip')).toHaveCount(1);

    const [plain] = await grid.checkboxInsets([0], 3);

    await grid.checkbox(0, 3).click();
    await expect(grid.cell(0, 3)).toHaveClass(/\bhtPendingCell\b/);
    await expect.poll(() => grid.checkboxInsets([0, 2], 3)).toEqual([plain, plain]);

    await grid.page.evaluate(() => (window as unknown as { hot: { alter(action: string, index: number): void } })
      .hot.alter('remove_row', 1));
    await expect(grid.cell(1, 3)).toHaveClass(/\bhtPendingRemoved\b/);
    await expect.poll(() => grid.checkboxInsets([1, 2], 3)).toEqual([plain, plain]);
  });
});
