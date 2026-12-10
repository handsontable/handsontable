import { test, expect } from '../fixtures/test';
import { EditorFieldOwnedByCellPage } from '../fixtures/pages/EditorFieldOwnedByCellPage';

/**
 * The field of an open editor is mounted in the grid root, outside every row. The cell being edited owns it
 * (`aria-owns`), so the accessibility tree holds the field inside that cell. One block reads Chromium's
 * accessibility tree through the DevTools protocol, so the file carries no engine tag.
 */
test.describe('the edited cell owns the field of the open editor', () => {
  let grid: EditorFieldOwnedByCellPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorFieldOwnedByCellPage(page, theme, bundle);
  });

  test('Enter makes the edited cell the only owner, of the focused field', async() => {
    await grid.goto();
    await grid.selectCell(1, 1);

    expect((await grid.ownedFieldState()).owners).toEqual([]);

    await grid.page.keyboard.press('Enter');
    await expect.poll(() => grid.editorOpened()).toBe(true);

    const state = await grid.ownedFieldState();

    expect(state.focused).toMatchObject({ tag: 'TEXTAREA', insideRoot: true });
    expect(state.focused?.id).not.toBe('');
    expect(state.owners).toEqual([{ testId: 'cell-1-1', overlay: 'ht_master', owns: state.focused?.id }]);
  });

  test('the accessibility tree holds the text field inside the edited cell', async() => {
    await grid.goto();
    await grid.selectCell(1, 1);
    await grid.page.keyboard.press('Enter');
    await expect.poll(() => grid.editorOpened()).toBe(true);

    await expect.poll(() => grid.focusedAxNode()).toMatchObject({ role: 'textbox', parentRole: 'gridcell' });
    expect((await grid.focusedAxNode())?.parentName).toContain('R1C1');
  });

  test('Escape removes the relation', async() => {
    await grid.goto();
    await grid.selectCell(1, 1);
    await grid.page.keyboard.press('Enter');
    await expect.poll(async() => (await grid.ownedFieldState()).owners.length).toBe(1);

    await grid.page.keyboard.press('Escape');

    await expect.poll(() => grid.editorOpened()).toBe(false);
    expect((await grid.ownedFieldState()).owners).toEqual([]);
  });

  test('a commit with Enter removes the relation', async() => {
    await grid.goto();
    await grid.selectCell(1, 1);
    await grid.page.keyboard.press('Enter');
    await expect.poll(async() => (await grid.ownedFieldState()).owners.length).toBe(1);

    await grid.page.keyboard.type('x');
    await grid.page.keyboard.press('Enter');

    await expect(grid.cell(1, 1)).toHaveText('R1C1x');
    await expect.poll(() => grid.editorOpened()).toBe(false);
    expect((await grid.ownedFieldState()).owners).toEqual([]);
  });

  test('an editor opened on another cell moves the relation to that cell', async() => {
    await grid.goto();
    await grid.selectCell(1, 1);
    await grid.page.keyboard.press('Enter');
    await expect.poll(async() => (await grid.ownedFieldState()).owners.length).toBe(1);

    await grid.page.keyboard.press('Tab');
    await grid.selectCell(3, 0);
    await grid.page.keyboard.press('F2');
    await expect.poll(() => grid.editorOpened()).toBe(true);

    const state = await grid.ownedFieldState();

    expect(state.owners).toEqual([{ testId: 'cell-3-0', overlay: 'ht_master', owns: state.focused?.id }]);
  });

  test('a scroll that redraws the rows keeps the relation on the edited cell alone', async() => {
    await grid.goto();
    await grid.selectCell(8, 1);
    await grid.page.keyboard.press('Enter');
    await expect.poll(() => grid.editorOpened()).toBe(true);

    const fieldId = (await grid.ownedFieldState()).focused?.id;

    await grid.scrollRowIntoBand(12);

    await expect(grid.cell(8, 1)).toHaveText('R8C1');
    await expect.poll(async() => (await grid.ownedFieldState()).owners)
      .toEqual([{ testId: 'cell-8-1', overlay: 'ht_master', owns: fieldId }]);
  });

  test('no cell owns the field while the edited cell is not drawn, and the cell owns it again when it is', async() => {
    await grid.goto();
    await grid.selectCell(1, 1);
    await grid.page.keyboard.press('Enter');
    await expect.poll(async() => (await grid.ownedFieldState()).owners.length).toBe(1);

    const fieldId = (await grid.ownedFieldState()).focused?.id;

    await grid.scrollRowIntoBand(80);
    await expect(grid.cell(80, 1)).toBeVisible();
    await expect.poll(async() => (await grid.ownedFieldState()).owners).toEqual([]);

    await grid.scrollRowIntoBand(1);
    await expect.poll(async() => (await grid.ownedFieldState()).owners)
      .toEqual([{ testId: 'cell-1-1', overlay: 'ht_master', owns: fieldId }]);
  });

  test('the select editor gives its cell the select element', async() => {
    await grid.goto();
    await grid.selectCell(1, 2);
    await grid.page.keyboard.press('Enter');
    await expect.poll(() => grid.editorOpened()).toBe(true);

    const state = await grid.ownedFieldState();

    expect(state.focused).toMatchObject({ tag: 'SELECT', insideRoot: true });
    expect(state.owners).toEqual([{ testId: 'cell-1-2', overlay: 'ht_master', owns: state.focused?.id }]);
  });

  test('a field in the portal is not owned', async() => {
    await grid.goto();
    await grid.selectCell(1, 3);
    await grid.page.keyboard.press('Enter');

    await expect(grid.portalField()).toBeFocused();
    await expect.poll(() => grid.editorOpened()).toBe(true);

    const state = await grid.ownedFieldState();

    expect(state.focused).toMatchObject({ testId: 'portal-field', insideRoot: false });
    expect(state.owners).toEqual([]);
  });

  test('a cell of a frozen row and column owns the field through the copy drawn on top', async() => {
    await grid.goto('frozen');
    await grid.selectCell(0, 0);
    await grid.page.keyboard.press('Enter');
    await expect.poll(() => grid.editorOpened()).toBe(true);

    const state = await grid.ownedFieldState();

    expect(state.owners).toEqual([
      { testId: 'cell-0-0', overlay: 'ht_clone_top_inline_start_corner', owns: state.focused?.id },
    ]);
  });

  test('with imeFastEdit the focused field of a closed editor is not owned', async() => {
    await grid.goto('ime');
    await grid.selectCellWithoutFocusWait(1, 1);

    await expect(grid.page.locator('textarea.handsontableInput')).toBeFocused();
    expect(await grid.editorOpened()).toBe(false);
    expect((await grid.ownedFieldState()).owners).toEqual([]);

    await grid.page.keyboard.press('Enter');
    await expect.poll(() => grid.editorOpened()).toBe(true);
    await expect.poll(async() => (await grid.ownedFieldState()).owners.map(owner => owner.testId))
      .toEqual(['cell-1-1']);
  });

  test('F2 on a column header makes that header the owner of the input, and Escape removes it', async() => {
    await grid.goto();
    await grid.selectCell(-1, 1);
    await grid.page.keyboard.press('F2');

    await expect(grid.headerInput()).toBeFocused();

    const state = await grid.ownedFieldState();

    expect(state.focused).toMatchObject({ tag: 'INPUT', insideRoot: true });
    expect(state.owners).toEqual([{ testId: 'col-header-1', overlay: 'ht_clone_top', owns: state.focused?.id }]);
    await expect.poll(() => grid.focusedAxNode()).toMatchObject({ role: 'textbox', parentRole: 'columnheader' });

    await grid.page.keyboard.press('Escape');

    await expect(grid.headerInput()).toBeHidden();
    expect((await grid.ownedFieldState()).owners).toEqual([]);
  });

  test('Escape gives the focus back to the cell after the cell stopped owning the field', async() => {
    await grid.goto();
    await grid.selectCell(1, 1);
    await grid.page.keyboard.press('Enter');
    await expect.poll(async() => (await grid.ownedFieldState()).owners.length).toBe(1);
    await grid.recordFocusOutsideField();

    await grid.page.keyboard.press('Escape');

    await expect(grid.cell(1, 1)).toBeFocused();
    expect(await grid.focusRecords()).toEqual([{ tag: 'TD', testId: 'cell-1-1', fieldOwned: false }]);
  });

  test('a commit with Enter moves the focus to the next cell after the cell stopped owning the field', async() => {
    await grid.goto();
    await grid.selectCell(1, 1);
    await grid.page.keyboard.press('Enter');
    await expect.poll(async() => (await grid.ownedFieldState()).owners.length).toBe(1);
    await grid.recordFocusOutsideField();

    await grid.page.keyboard.type('x');
    await grid.page.keyboard.press('Enter');

    await expect(grid.cell(2, 1)).toBeFocused();
    await expect(grid.cell(1, 1)).toHaveText('R1C1x');

    const records = await grid.focusRecords();

    expect(records.at(-1)).toEqual({ tag: 'TD', testId: 'cell-2-1', fieldOwned: false });
    expect(records.filter(record => record.fieldOwned)).toEqual([]);
  });

  test('Escape in a header input gives the focus back to the header after it stopped owning the input', async() => {
    await grid.goto();
    await grid.selectCell(-1, 1);
    await grid.page.keyboard.press('F2');
    await expect(grid.headerInput()).toBeFocused();
    await expect.poll(async() => (await grid.ownedFieldState()).owners.length).toBe(1);
    await grid.recordFocusOutsideField();

    await grid.page.keyboard.press('Escape');

    await expect(grid.headerInput()).toBeHidden();
    await expect(grid.columnHeader(1)).toBeFocused();

    const records = await grid.focusRecords();

    expect(records.at(-1)).toEqual({ tag: 'TH', testId: 'col-header-1', fieldOwned: false });
    expect(records.filter(record => record.fieldOwned)).toEqual([]);
  });
});
