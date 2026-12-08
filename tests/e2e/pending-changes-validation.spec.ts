import { test, expect } from '../fixtures/test';
import { PendingChangesDecorationPage } from '../fixtures/pages/PendingChangesDecorationPage';

// leg-declarations: ignore computed-style -- the page object's colors() reads computed styles, and this spec never calls it: it asserts classes, text, ARIA and data
// leg-declarations: ignore css-token -- the page object's colors() and backgroundToken() read theme tokens, and this spec calls neither

/**
 * PendingChanges, stage 4: a commit refuses an invalid pending cell and says so to a screen reader, a
 * commit saves the editor the user is typing in, a discard closes it, and `commitAsync()` waits for a
 * numeric cell's validator. Real key presses on the built bundle; the unit suite covers the API in depth.
 * A `numeric` cell reaches the pending layer when its validator answers, a task after the key, so every
 * read after a numeric edit waits on the cell's class or polls.
 */
test.describe('pending changes and validation', () => {
  let grid: PendingChangesDecorationPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesDecorationPage(page, theme, bundle);
    await grid.gotoWith();
  });

  test('commit() refuses an invalid pending cell, announces it, and commits once the value is fixed', async() => {
    await grid.typeIntoCell(0, 1, 'abc');

    const cell = grid.cell(0, 1);

    await expect(cell).toHaveClass(/\bhtInvalid\b/);
    await expect(cell).toHaveAttribute('aria-invalid', 'true');
    await expect(cell).toHaveClass(/\bhtPendingCell\b/);

    expect(await grid.commit()).toBe(false);

    await expect(grid.politeAnnouncer()).toHaveText('Changes not saved: 1 cell is invalid');
    expect(await grid.appValue(0, 'qty')).toBe(1);
    expect(await grid.afterChangeSources()).toEqual([]);
    expect(await grid.isActive()).toBe(true);
    await expect(cell).toHaveClass(/\bhtPendingCell\b/);

    // Enter moved the selection down a row; ArrowUp brings it back (a second click would be a double click).
    await grid.page.keyboard.press('ArrowUp');
    await grid.typeIntoSelected('7');
    await expect(cell).not.toHaveClass(/\bhtInvalid\b/);

    expect(await grid.commitAsync()).toBe(true);
    expect(await grid.appValue(0, 'qty')).toBe(7);
    expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit']);
    await expect(grid.politeAnnouncer()).toHaveText('1 change saved');
    await expect(cell).not.toHaveClass(/\bhtPendingCell\b/);
  });

  test('discard() takes the invalid mark off the value it restores', async() => {
    await grid.typeIntoCell(0, 1, 'abc');

    const cell = grid.cell(0, 1);

    await expect(cell).toHaveAttribute('aria-invalid', 'true');

    expect(await grid.discard()).toBe(true);

    await expect(cell).toHaveText('1');
    await expect(cell).not.toHaveClass(/\bhtInvalid\b/);
    await expect(cell).not.toHaveAttribute('aria-invalid', 'true');
    expect(await grid.pendingCells()).toEqual([]);
  });

  test('commit() saves the value typed into an open text editor', async() => {
    await grid.cell(0, 0).click();
    await grid.page.keyboard.type('Zulu');
    expect(await grid.isEditorOpened()).toBe(true);

    expect(await grid.commit()).toBe(true);

    expect(await grid.isEditorOpened()).toBe(false);
    expect(await grid.appValue(0, 'name')).toBe('Zulu');
    expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit']);
    await expect(grid.cell(0, 0)).toHaveText('Zulu');
    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
  });

  test('commit() saves an open numeric editor but waits for its validator; commitAsync() does not', async() => {
    await grid.cell(1, 1).click();
    await grid.page.keyboard.type('42');
    expect(await grid.isEditorOpened()).toBe(true);

    // The save starts the validator, so the value is not pending yet when commit() looks.
    expect(await grid.commit()).toBe(false);
    await expect.poll(() => grid.hasPendingValidations()).toBe(false);
    await expect.poll(() => grid.pendingCells())
      .toEqual([{ physicalRow: 1, prop: 'qty', oldValue: 2, newValue: 42 }]);
    expect(await grid.appValue(1, 'qty')).toBe(2);
    expect(await grid.afterChangeSources()).toEqual([]);

    await grid.cell(2, 1).click();
    await grid.page.keyboard.type('9');
    expect(await grid.isEditorOpened()).toBe(true);

    // The editor's value is saved by the call and validated after it: the promise waits for the answer.
    expect(await grid.commitAsync()).toBe(true);
    expect(await grid.appValue(1, 'qty')).toBe(42);
    expect(await grid.appValue(2, 'qty')).toBe(9);
    expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit']);
    expect(await grid.pendingCells()).toEqual([]);
    await expect(grid.politeAnnouncer()).toHaveText('2 changes saved');
  });

  test('discard() closes an open editor without saving it', async() => {
    await grid.typeIntoCell(2, 0, 'Yankee');
    await grid.cell(0, 0).click();
    await grid.page.keyboard.type('Zulu');
    expect(await grid.isEditorOpened()).toBe(true);

    expect(await grid.discard()).toBe(true);

    expect(await grid.isEditorOpened()).toBe(false);
    await expect(grid.cell(0, 0)).toHaveText('Alpha');
    await expect(grid.cell(2, 0)).toHaveText('Charlie');
    expect(await grid.pendingCells()).toEqual([]);
    expect(await grid.appValue(0, 'name')).toBe('Alpha');
    expect(await grid.afterChangeSources()).toEqual([]);
  });
});
