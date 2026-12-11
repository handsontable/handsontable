import { test, expect } from '../fixtures/test';
import { EditorRejectionPage, COLUMN } from '../fixtures/pages/EditorRejectionPage';
import {
  assertiveAnnouncements,
  pauseAnnouncementClock,
  recordAnnouncements,
  settleAnnouncements,
} from '../fixtures/announcements';

/**
 * A value the validator rejects under `allowInvalid: false` keeps the editor open. The user is told why:
 * the field carries `aria-invalid="true"` while the rejection stands, and the rejection is announced
 * through the assertive live region. A custom editor names its field through `getInvalidStateElement()`;
 * one that names none still gets the announcement. Nothing changes with `ariaTags: false`.
 *
 * Fixture data: the text and custom columns hold two-character values (`ab`, `cd`, `ef`) and accept fewer
 * than three characters. Due holds dates, Status `Open` or `Closed`, the two multiselect columns one pick each
 * (`Red` in row 0) and accept no more, and Qty a number.
 */
const REJECTED = 'Invalid value. Correct it, or press Escape to cancel.';

test.describe('A value the validator rejects', () => {
  let grid: EditorRejectionPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorRejectionPage(page, theme, bundle);
    await grid.goto();
  });

  test('text editor: marks the field invalid and announces it, edited from the keyboard', async({ page }) => {
    await grid.selectCell(0, COLUMN.text);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();
    await expect(grid.textField()).not.toHaveAttribute('aria-invalid');

    await page.keyboard.press('End');
    await page.keyboard.type('c');
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(grid.textField()).toHaveAttribute('aria-invalid', 'true');
    await expect(grid.textField()).toBeFocused();
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');

    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('x');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('x');
    await expect(grid.textField()).not.toHaveAttribute('aria-invalid');
  });

  test('date editor: a cleared required date marks the field invalid and announces it', async({ page }) => {
    await grid.selectCell(0, COLUMN.date);
    await page.keyboard.press('Enter');
    await expect(grid.dateField()).toBeFocused();

    await grid.dateField().fill('');
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(grid.dateField()).toHaveAttribute('aria-invalid', 'true');
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(0, COLUMN.date)).toBe('2024-06-10');

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await expect(grid.dateField()).not.toHaveAttribute('aria-invalid');
  });

  test('select editor: a rejected option marks the select invalid and announces it', async({ page }) => {
    await grid.selectCell(0, COLUMN.select);
    await page.keyboard.press('Enter');
    await expect(grid.selectField()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.selectField()).toHaveValue('Archived');
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(grid.selectField()).toHaveAttribute('aria-invalid', 'true');
    // The select still shows the rejected option, so the mark describes what the user sees.
    await expect(grid.selectField()).toHaveValue('Archived');
    expect(await grid.sourceAt(0, COLUMN.select)).toBe('Open');

    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.select)).toBe('Closed');
    await expect(grid.selectField()).not.toHaveAttribute('aria-invalid');
  });

  test('Escape clears the state, and the next cell opens without it', async({ page }) => {
    await grid.selectCell(0, COLUMN.text);
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await page.keyboard.type('c');
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toHaveAttribute('aria-invalid', 'true');

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await expect(grid.textField()).not.toHaveAttribute('aria-invalid');
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();
    await expect(grid.textField()).toHaveValue('cd');
    await expect(grid.textField()).not.toHaveAttribute('aria-invalid');
  });

  test('custom editor: the element getInvalidStateElement() names is marked', async({ page }) => {
    const field = grid.customField('named');

    await grid.selectCell(0, COLUMN.customNamed);
    await page.keyboard.press('Enter');
    await expect(field).toBeFocused();

    await field.fill('abc');
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(field).toHaveAttribute('aria-invalid', 'true');

    await field.fill('x');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.customNamed)).toBe('x');
    await expect(field).not.toHaveAttribute('aria-invalid');
  });

  test('custom editor that names no element: the rejection is still announced', async({ page }) => {
    const field = grid.customField('unnamed');

    await grid.selectCell(0, COLUMN.customUnnamed);
    await page.keyboard.press('Enter');
    await expect(field).toBeFocused();

    await field.fill('abc');
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(field).not.toHaveAttribute('aria-invalid');
    expect(await grid.isEditorOpened()).toBe(true);
  });

  test('custom editor: an application\'s aria-invalid="false" is replaced, then put back', async({ page }) => {
    const field = grid.customField('own');

    await grid.selectCell(0, COLUMN.customOwnState);
    await page.keyboard.press('Enter');
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute('aria-invalid', 'false');

    await field.fill('abc');
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(field).toHaveAttribute('aria-invalid', 'true');

    await field.fill('x');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await expect(field).toHaveAttribute('aria-invalid', 'false');
  });

  test('numeric editor: a value that is not a number marks the field invalid and announces it', async({ page }) => {
    await grid.selectCell(0, COLUMN.numeric);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();

    await grid.textField().fill('abc');
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(grid.textField()).toHaveAttribute('aria-invalid', 'true');
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(0, COLUMN.numeric)).toBe(1);
  });

  test('multiselect editor: marks the search input, announces, and keeps the picks', async({ page }) => {
    await grid.selectCell(0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await expect(grid.multiselectSearch()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(grid.multiselectOption('Green')).toBeChecked();
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
    await expect(grid.multiselectSearch()).toBeFocused();
    // The list still shows what was rejected, so the mark describes what the user sees.
    await expect(grid.multiselectOption('Green')).toBeChecked();
    expect(await grid.editorValue()).toEqual(['Red', 'Green']);
    expect(await grid.sourceAt(0, COLUMN.multiselect)).toEqual(['Red']);

    await page.keyboard.press('Escape');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');
    expect(await grid.sourceAt(0, COLUMN.multiselect)).toEqual(['Red']);
  });

  test('multiselect editor without the search input: the rejection is announced, nothing is marked', async({
    page,
  }) => {
    await grid.selectCell(0, COLUMN.multiselectNoSearch);
    await page.keyboard.press('Enter');
    await expect(grid.multiselectOption('Red')).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    await page.keyboard.press('Enter');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    expect(await grid.isEditorOpened()).toBe(true);
    await expect(grid.multiselectInvalidElements()).toHaveCount(0);
    await expect(grid.multiselectOption('Green')).toBeChecked();
  });

  // The multiselect editor saves each check and uncheck without a confirm, so a rejected check is identified
  // when it is made, not on the next Enter.
  test('multiselect editor: a rejected check is identified at once, and an accepted one clears it', async({
    page,
  }) => {
    await grid.selectCell(0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await expect(grid.multiselectSearch()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');

    await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
    // The focus stays on the option, so the next Space can take the pick back.
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await expect(grid.multiselectOption('Green')).toBeChecked();
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(0, COLUMN.multiselect)).toEqual(['Red']);

    await page.keyboard.press('Space');

    await expect(grid.multiselectOption('Green')).not.toBeChecked();
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');
    expect(await grid.sourceAt(0, COLUMN.multiselect)).toEqual(['Red']);
  });

  test('multiselect editor without the search input: a rejected check is announced at once, nothing is marked',
    async({ page }) => {
      await grid.selectCell(0, COLUMN.multiselectNoSearch);
      await page.keyboard.press('Enter');
      await expect(grid.multiselectOption('Red')).toBeFocused();

      await page.keyboard.press('ArrowDown');
      await expect(grid.multiselectOption('Green')).toBeFocused();
      await page.keyboard.press('Space');

      await expect(grid.assertiveAnnouncer()).toHaveText(REJECTED);
      expect(await grid.isEditorOpened()).toBe(true);
      await expect(grid.multiselectInvalidElements()).toHaveCount(0);
      await expect(grid.multiselectOption('Green')).toBeChecked();
      expect(await grid.sourceAt(0, COLUMN.multiselectNoSearch)).toEqual(['Red']);
    });

  test('multiselect editor: a chip removed from the cell takes the mark away with the rejected pick', async({
    page,
  }) => {
    await grid.selectCell(0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');

    // The cell still shows the stored pick. Removing its chip resets the list to what the cell stores.
    await grid.cell(0, COLUMN.multiselect).locator('.ht-multi-select-chip-remove').click();

    await expect.poll(() => grid.sourceAt(0, COLUMN.multiselect)).toEqual([]);
    await expect(grid.multiselectOption('Green')).not.toBeChecked();
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');
  });

  test('multiselect editor with allowInvalid: true: a check the validator rejects is stored, nothing is marked', async({
    page,
  }) => {
    await grid.selectCell(0, COLUMN.multiselectAllowInvalid);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    const answersBefore = await grid.validatedCount();

    await page.keyboard.press('Space');

    // The positive control: the validator answered, and the grid stored the value it rejected.
    await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);
    expect(await grid.sourceAt(0, COLUMN.multiselectAllowInvalid)).toEqual(['Red', 'Green']);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');
    await expect(grid.assertiveAnnouncer()).toHaveText('');
  });
});

test.describe('Announcements of a rejected value, counted', () => {
  test('one announcement per rejected confirm, and another for the next one', async({ page, theme, bundle }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await grid.selectCell(0, COLUMN.text);
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await page.keyboard.type('c');

    await page.keyboard.press('Enter');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);

    await page.keyboard.press('Enter');
    await settleAnnouncements(page);
    // The repeat carries a trailing no-break space: VoiceOver says nothing for the text it read last.
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED, `${REJECTED}\u00A0`]);
    await expect(grid.textField()).toHaveAttribute('aria-invalid', 'true');
  });

  test('multiselect: one announcement per rejected check, none for an accepted one', async({
    page,
    theme,
    bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await grid.selectCell(0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    await page.keyboard.press('Space');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);

    const answersBefore = await grid.validatedCount();

    // Unchecking leaves one pick, which the validator accepts: the positive control is its answer.
    await page.keyboard.press('Space');
    await settleAnnouncements(page);
    await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');

    await page.keyboard.press('Space');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED, `${REJECTED}\u00A0`]);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
  });

  test('multiselect: a confirm of a rejected check announces once more, through the confirm', async({
    page,
    theme,
    bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await grid.selectCell(0, COLUMN.multiselectNoSearch);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    await page.keyboard.press('Space');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);

    await page.keyboard.press('Enter');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED, `${REJECTED}\u00A0`]);
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(0, COLUMN.multiselectNoSearch)).toEqual(['Red']);
  });

  test('multiselect: an answer for picks the user has changed since is ignored', async({ page, theme, bundle }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await grid.selectCell(0, COLUMN.multiselectHeld);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    // Check Green, then uncheck it, before the validator answers either save.
    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    await expect(grid.multiselectOption('Green')).not.toBeChecked();
    expect(await grid.heldAnswerCount()).toBe(2);

    // The rejection of Red and Green arrives after the user took Green back: it describes nothing on screen.
    await grid.releaseHeldAnswer(0);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');

    await grid.releaseHeldAnswer(1);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);

    // The positive control: the same rejection, for the picks on screen, marks the field and is announced.
    await page.keyboard.press('Space');
    await expect(grid.multiselectOption('Green')).toBeChecked();
    expect(await grid.heldAnswerCount()).toBe(3);
    await grid.releaseHeldAnswer(2);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
    expect(await grid.sourceAt(0, COLUMN.multiselectHeld)).toEqual(['Red']);
  });

  test('multiselect: an answer to a save made before Escape is ignored after the editor opens again', async({
    page,
    theme,
    bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await grid.selectCell(0, COLUMN.multiselectHeld);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    expect(await grid.heldAnswerCount()).toBe(1);

    await page.keyboard.press('Escape');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);

    // The answer arrives in a new editor session, before that session saved anything.
    await page.keyboard.press('Enter');
    await expect(grid.multiselectSearch()).toBeFocused();
    await grid.releaseHeldAnswer(0);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    expect(await grid.heldAnswerCount()).toBe(2);

    // The positive control: the answer to the save on screen is announced, once.
    await grid.releaseHeldAnswer(1);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
  });

  test('multiselect: an answer to a save made before a chip removal is ignored', async({ page, theme, bundle }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await grid.selectCell(0, COLUMN.multiselectHeld);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    expect(await grid.heldAnswerCount()).toBe(1);

    // The cell still shows the stored pick. Removing its chip writes an empty set, which the validator accepts.
    await grid.cell(0, COLUMN.multiselectHeld).locator('.ht-multi-select-chip-remove').click();
    await expect.poll(() => grid.heldAnswerCount()).toBe(2);
    await grid.releaseHeldAnswer(1);
    await expect.poll(() => grid.sourceAt(0, COLUMN.multiselectHeld)).toEqual([]);
    await expect(grid.multiselectOption('Green')).not.toBeChecked();

    // The rejection of Red and Green arrives after the list went back to the stored, empty set.
    const answersBefore = await grid.validatedCount();

    await grid.releaseHeldAnswer(0);
    await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');
  });

  test('multiselect: a rejected check is identified when a beforeValidate listener rewrites the value', async({
    page,
    theme,
    bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await page.evaluate(() => {
      const { hot } = window as unknown as {
        hot: { addHook(key: string, callback: (value: unknown) => unknown, orderIndex?: number): void };
      };

      // A high order index, so the rewrite runs after listeners added later with the default one.
      hot.addHook('beforeValidate', value => (Array.isArray(value) ? value.slice().reverse() : value), 100);
    });
    await grid.selectCell(0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    await page.keyboard.press('Space');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
    expect(await grid.sourceAt(0, COLUMN.multiselect)).toEqual(['Red']);
  });

  test('multiselect: one shared validated object still tells the answers of two saves apart', async({
    page,
    theme,
    bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await page.evaluate(() => {
      const { hot } = window as unknown as {
        hot: { addHook(key: string, callback: (value: unknown) => unknown): void };
      };
      // Every save hands the validator this one array, which it rejects.
      const shared = ['Red', 'Green'];

      hot.addHook('beforeValidate', value => (Array.isArray(value) ? shared : value));
    });
    await grid.selectCell(0, COLUMN.multiselectHeld);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    await expect(grid.multiselectOption('Green')).not.toBeChecked();
    expect(await grid.heldAnswerCount()).toBe(2);

    // The answer to the check arrives after the uncheck: the same object, but not the latest save's answer.
    await grid.releaseHeldAnswer(0);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');

    // The positive control: the answer to the uncheck is the validator's verdict on the latest save.
    await grid.releaseHeldAnswer(1);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
  });

  test('multiselect: a rejection taken back before it is announced is not announced', async({
    page,
    theme,
    bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    // A step slower than the announcer's delay would let the message being taken back be written.
    await pauseAnnouncementClock(page);
    await grid.selectCell(0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    // Check Green (rejected), then uncheck it (accepted) before the announcement is made.
    await page.keyboard.press('Space');
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
    await page.keyboard.press('Space');
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);

    // Check Green again (rejected), then close the editor before the announcement is made.
    await page.keyboard.press('Space');
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);

    // The positive control: a rejection left standing is announced.
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
  });

  test('a rejected confirm taken back before it is announced is not announced', async({ page, theme, bundle }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    // A step slower than the announcer's delay would let the message being taken back be written.
    await pauseAnnouncementClock(page);

    // A rejected Enter in the text editor, then Escape before the announcement is made.
    await grid.selectCell(0, COLUMN.text);
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await page.keyboard.type('c');
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toHaveAttribute('aria-invalid', 'true');
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);

    // A rejected check, announced; then a rejected confirm, and an accepted uncheck before its announcement.
    await grid.selectCell(0, COLUMN.multiselectNoSearch);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    // The rejected confirm focuses the editor again, on its first option.
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(grid.multiselectOption('Green')).not.toBeChecked();
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    expect(await grid.sourceAt(0, COLUMN.multiselectNoSearch)).toEqual(['Red']);

    // The positive control: a rejected check and a rejected confirm left standing are both announced.
    await page.keyboard.press('Space');
    await settleAnnouncements(page);
    await page.keyboard.press('Enter');
    await settleAnnouncements(page);
    expect((await assertiveAnnouncements(page)).length).toBe(3);
  });

  test('multiselect: validations of another cell, with another source, or by validateCells() leave the field alone',
    async({ page, theme, bundle }) => {
      const grid = new EditorRejectionPage(page, theme, bundle);
      const setData = (row: number, value: unknown, source?: string) => page.evaluate(([r, c, v, s]) => {
        const { hot } = window as unknown as {
          hot: { setDataAtCell(row: number, col: number, value: unknown, source?: string): void };
        };

        hot.setDataAtCell(r as number, c as number, v, s as string | undefined);
      }, [row, COLUMN.multiselect, value, source] as const);

      await recordAnnouncements(page);
      await grid.goto();
      await grid.selectCell(0, COLUMN.multiselect);
      await page.keyboard.press('Enter');
      await expect(grid.multiselectSearch()).toBeFocused();

      // Picks the validator rejects, written to another row with the editor's own source.
      let answersBefore = await grid.validatedCount();

      await setData(1, ['Red', 'Green']);
      await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);

      // The same picks, written to the edited cell with another source.
      answersBefore = await grid.validatedCount();
      await setData(0, ['Red', 'Green'], 'external');
      await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);

      await settleAnnouncements(page);
      expect(await assertiveAnnouncements(page)).toEqual([]);
      await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');
      expect(await grid.isEditorOpened()).toBe(true);

      // A rejected check marks the field; validateCells() then accepts the stored pick, which must not clear it.
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(grid.multiselectOption('Green')).toBeFocused();
      await page.keyboard.press('Space');
      await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');

      answersBefore = await grid.validatedCount();
      await page.evaluate(() => {
        (window as unknown as { hot: { validateCells(): void } }).hot.validateCells();
      });
      await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);
      await settleAnnouncements(page);
      expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
      await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
    });

  test('multiselect: a confirm closes on its own acceptance, not on an earlier check\'s rejection', async({
    page,
    theme,
    bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await grid.selectCell(0, COLUMN.multiselectHeld);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    // Check Green (Red and Green, rejected), uncheck it (Red), then confirm Red, before any answer arrives.
    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    await expect(grid.multiselectOption('Green')).not.toBeChecked();
    await page.keyboard.press('Enter');
    await expect.poll(() => grid.heldAnswerCount()).toBe(3);
    expect(await grid.isEditorWaiting()).toBe(true);

    // The check's rejection is not the confirm's answer: the editor keeps waiting, unmarked and silent.
    await grid.releaseHeldAnswer(0);
    await settleAnnouncements(page);
    expect(await grid.isEditorWaiting()).toBe(true);
    expect(await assertiveAnnouncements(page)).toEqual([]);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');

    // Neither is the uncheck's acceptance.
    await grid.releaseHeldAnswer(1);
    expect(await grid.isEditorWaiting()).toBe(true);

    // The confirm's own acceptance closes the editor on the value the user confirmed.
    await grid.releaseHeldAnswer(2);
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
    expect(await grid.sourceAt(0, COLUMN.multiselectHeld)).toEqual(['Red']);
  });

  test('multiselect: a confirm reopens on its own rejection, not closed by an earlier check\'s acceptance', async({
    page,
    theme,
    bundle,
  }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await grid.selectCell(0, COLUMN.multiselectHeld);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Red')).toBeFocused();

    // Uncheck Red (an empty set), check Green (Green alone, accepted), check Blue (Green and Blue, rejected),
    // then confirm, before any answer arrives.
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Blue')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(grid.multiselectOption('Blue')).toBeChecked();
    await page.keyboard.press('Enter');
    await expect.poll(() => grid.heldAnswerCount()).toBe(4);

    // The acceptance of Green alone is not the confirm's answer: the editor keeps waiting.
    await grid.releaseHeldAnswer(1);
    await expect.poll(() => grid.sourceAt(0, COLUMN.multiselectHeld)).toEqual(['Green']);
    expect(await grid.isEditorWaiting()).toBe(true);
    expect(await grid.isEditorOpened()).toBe(true);

    // The confirm's own rejection keeps the editor open, marked, and announced once.
    await grid.releaseHeldAnswer(3);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.isEditorWaiting()).toBe(false);
    expect(await grid.sourceAt(0, COLUMN.multiselectHeld)).toEqual(['Green']);

    // The answers left to the empty set and to Green and Blue describe saves the confirm already answered for:
    // the rejection stays announced once, and the editor stays open and marked.
    const answersBefore = await grid.validatedCount();

    await grid.releaseHeldAnswer(0);
    await grid.releaseHeldAnswer(2);
    await expect.poll(() => grid.validatedCount()).toBe(answersBefore + 2);
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    expect(await grid.isEditorOpened()).toBe(true);
    await expect(grid.multiselectSearch()).toHaveAttribute('aria-invalid', 'true');
  });
});

test.describe('A value the validator rejects, with ariaTags off', () => {
  test('keeps the editor open, and writes and announces nothing', async({ page, theme, bundle }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto({ aria: 'off' });
    await expect(grid.assertiveAnnouncer()).toHaveCount(1);

    await grid.selectCell(0, COLUMN.text);
    await page.keyboard.press('Enter');
    await expect(grid.textField()).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.type('c');
    await expect(grid.textField()).toHaveValue('abc');

    const answersBefore = await grid.validatedCount();

    await page.keyboard.press('Enter');
    // The clock is fake: run it, so the validator answers.
    await settleAnnouncements(page);

    // The positive control: the validator answered, and the editor stayed open on the stored value.
    await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);
    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(0, COLUMN.text)).toBe('ab');

    // Past the announcer's delay after the answer, so a late write would be in the log.
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
    await expect(grid.textField()).not.toHaveAttribute('aria-invalid');
  });

  test('a rejected multiselect check marks and announces nothing', async({ page, theme, bundle }) => {
    const grid = new EditorRejectionPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto({ aria: 'off' });
    await expect(grid.assertiveAnnouncer()).toHaveCount(1);

    await grid.selectCell(0, COLUMN.multiselect);
    await page.keyboard.press('Enter');
    await expect(grid.multiselectSearch()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiselectOption('Green')).toBeFocused();

    const answersBefore = await grid.validatedCount();

    await page.keyboard.press('Space');
    await settleAnnouncements(page);

    // The positive control: the validator answered, and the cell kept its stored value.
    await expect.poll(() => grid.validatedCount()).toBeGreaterThan(answersBefore);
    expect(await grid.sourceAt(0, COLUMN.multiselect)).toEqual(['Red']);
    await expect(grid.multiselectOption('Green')).toBeChecked();

    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
    await expect(grid.multiselectSearch()).not.toHaveAttribute('aria-invalid');
  });
});
