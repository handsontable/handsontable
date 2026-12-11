import { test, expect } from '../fixtures/test';
import { PendingChangesDecorationPage } from '../fixtures/pages/PendingChangesDecorationPage';

// leg-declarations: ignore computed-style -- the page object's colors() reads computed styles, and this spec never calls it: it asserts classes, text, ARIA and data
// leg-declarations: ignore css-token -- the page object's colors() and backgroundToken() read theme tokens, and this spec calls neither

/**
 * PendingChanges, stage 4: a server push (`'pendingChanges.bypass'`) to a cell the user changed becomes the
 * value the cell is changed FROM, and the `autoStart: false` session flow. Real key presses on the built
 * bundle; the unit suite covers the API in depth.
 */
test.describe('pending changes session', () => {
  let grid: PendingChangesDecorationPage;

  test.beforeEach(({ page, theme, bundle }) => {
    grid = new PendingChangesDecorationPage(page, theme, bundle);
  });

  test('a bypass setDataAtCell() write to a changed cell becomes its committed value', async() => {
    // `onChange` repaints only changed cells: the crossed-out value must follow the server value anyway.
    await grid.gotoWith({ showPrevious: true, renderMode: 'onChange' });
    await grid.typeIntoCell(0, 0, 'Zulu');
    await expect(grid.previousValue(0, 0)).toHaveText('Alpha');

    await grid.writeWithBypass('setDataAtCell', 0, 'name', 'Server');

    expect(await grid.appValue(0, 'name')).toBe('Server');
    await expect(grid.newValue(0, 0)).toHaveText('Zulu');
    await expect(grid.previousValue(0, 0)).toHaveText('Server');
    await expect(grid.cell(0, 0)).toHaveAccessibleName('Zulu changed from Server');
    expect(await grid.pendingCells())
      .toEqual([{ physicalRow: 0, prop: 'name', oldValue: 'Server', newValue: 'Zulu' }]);
    // A pass-through write fires its `afterChange` at once.
    expect(await grid.afterChangeSources()).toEqual(['pendingChanges.bypass']);

    expect(await grid.discard()).toBe(true);

    await expect(grid.cell(0, 0)).toHaveText('Server');
    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
  });

  test('a bypass setSourceDataAtCell() write to a changed cell becomes its committed value', async() => {
    await grid.gotoWith({ showPrevious: true, renderMode: 'onChange' });
    await grid.typeIntoCell(0, 0, 'Zulu');
    await expect(grid.previousValue(0, 0)).toHaveText('Alpha');
    await grid.recordSetSourceDataAtCell();

    await grid.writeWithBypass('setSourceDataAtCell', 0, 'name', 'Server');

    expect(await grid.appValue(0, 'name')).toBe('Server');
    await expect(grid.newValue(0, 0)).toHaveText('Zulu');
    await expect(grid.previousValue(0, 0)).toHaveText('Server');
    await expect(grid.cell(0, 0)).toHaveAccessibleName('Zulu changed from Server');
    expect(await grid.pendingCells())
      .toEqual([{ physicalRow: 0, prop: 'name', oldValue: 'Server', newValue: 'Zulu' }]);
    // `setSourceDataAtCell()` never fires `afterChange`, with or without a session: only its own hook.
    expect(await grid.afterChangeSources()).toEqual([]);
    expect(await grid.afterSetSourceDataAtCellSources()).toEqual(['pendingChanges.bypass']);

    expect(await grid.commit()).toBe(true);

    expect(await grid.appValue(0, 'name')).toBe('Zulu');
    expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit']);
    await expect(grid.cell(0, 0)).toHaveText('Zulu');
    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
  });

  test('a bypass write equal to the pending value leaves no change', async() => {
    await grid.gotoWith({ renderMode: 'onChange' });
    await grid.typeIntoCell(0, 0, 'Zulu');
    await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);

    await grid.writeWithBypass('setSourceDataAtCell', 0, 'name', 'Zulu');

    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.marker(0, 0)).toHaveCount(0);
    await expect(grid.cell(0, 0)).toHaveText('Zulu');
    expect(await grid.pendingCells()).toEqual([]);
    expect(await grid.appValue(0, 'name')).toBe('Zulu');
  });

  test('a valid bypass write to an invalid pending numeric cell keeps it invalid', async() => {
    await grid.gotoWith();
    await grid.typeIntoCell(0, 1, 'abc');

    const cell = grid.cell(0, 1);

    await expect(cell).toHaveAttribute('aria-invalid', 'true');

    await grid.writeWithBypass('setDataAtCell', 0, 'qty', 5);

    // The bypass write is validated first and lands after its answer; the pending value is then validated
    // again, counted in hasPendingValidations().
    await expect.poll(() => grid.appValue(0, 'qty')).toBe(5);
    await expect.poll(() => grid.hasPendingValidations()).toBe(false);

    await expect(cell).toHaveText('abc');
    await expect(cell).toHaveClass(/\bhtInvalid\b/);
    await expect(cell).toHaveAttribute('aria-invalid', 'true');
    expect(await grid.pendingCells())
      .toEqual([{ physicalRow: 0, prop: 'qty', oldValue: 5, newValue: 'abc' }]);
    expect(await grid.commit()).toBe(false);
    expect(await grid.appValue(0, 'qty')).toBe(5);
  });

  test('autoStart: false writes the data until start(), and commit() ends the session', async() => {
    await grid.gotoWith({ autoStart: false });
    expect(await grid.isActive()).toBe(false);

    await grid.typeIntoCell(0, 0, 'Zulu');
    expect(await grid.appValue(0, 'name')).toBe('Zulu');
    expect(await grid.afterChangeSources()).toEqual(['edit']);
    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);

    await grid.start();
    expect(await grid.isActive()).toBe(true);
    await grid.typeIntoCell(1, 0, 'Yankee');
    await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingCell\b/);
    expect(await grid.appValue(1, 'name')).toBe('Bravo');
    expect(await grid.afterChangeSources()).toEqual(['edit']);

    expect(await grid.commit()).toBe(true);
    expect(await grid.isActive()).toBe(false);
    expect(await grid.appValue(1, 'name')).toBe('Yankee');
    await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingCell\b/);

    await grid.typeIntoCell(2, 0, 'X-ray');
    expect(await grid.appValue(2, 'name')).toBe('X-ray');
    expect(await grid.afterChangeSources()).toEqual(['edit', 'pendingChanges.commit', 'edit']);
    await expect(grid.cell(2, 0)).not.toHaveClass(/\bhtPendingCell\b/);
  });
});
