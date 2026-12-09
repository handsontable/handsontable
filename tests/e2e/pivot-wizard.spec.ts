import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PivotPage, type PivotPageOptions } from '../fixtures/pages/PivotPage';

/**
 * The wizard of the Pivot plugin (`pivot.wizard`): the start prompt of the fields UI offers "Guide me",
 * which opens the "Create a pivot table" dialog in the source grid's Dialog plugin. The spec drives it
 * with real presses and keys, and asserts the outcome through the controller (config, shown view), the
 * focus, and the roles and names a user of assistive technology gets.
 *
 * The page object of the fixture measures boxes, so the spec declares the theme axis.
 */
const EMPTY: PivotPageOptions = { layout: 'empty', dialog: true, notification: true, filters: true };
const DONE = 'Your pivot table is ready';
// The aside's padding and the swap button row above its table, with room to spare on every theme.
const ASIDE_CHROME_PX = 48;
const NEED_NUMBER = 'Pick a number to show, or put something down the side.';

test.describe('Pivot wizard', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  /**
   * Reads the layout the controller holds.
   *
   * @returns {Promise<object>}
   */
  async function layout(): Promise<{ rows: unknown, columns: unknown, values: unknown }> {
    const { rows, columns, values } = await pivot.getConfig();

    return { rows, columns, values };
  }

  /**
   * Opens the wizard from "Guide me" and goes to step 1.
   */
  async function start(): Promise<void> {
    await pivot.guideButton.click();
    await pivot.expectWizardScreen('welcome');
    await pivot.wizardButton('Start →').click();
    await pivot.expectWizardScreen('rows');
  }

  /**
   * Picks a field card and waits until it is pressed.
   *
   * @param {string} field The field key.
   * @param {string} [scope] A selector that narrows the card to a level, a number, or a section.
   */
  async function pick(field: string, scope = '[data-level="0"]'): Promise<void> {
    const card = pivot.wizardCard(field, scope);
    const more = pivot.wizard.locator(`${scope} .ht-pivot-wizard__more[aria-expanded="false"]`);

    // The fields past the first ones are under "More fields".
    if (await card.isHidden() && await more.count() > 0) {
      await more.first().click();
    }

    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
  }

  /**
   * Walks a first run to step 3 with Region down the side, Category across the top, and Revenue.
   */
  async function toNumbers(): Promise<void> {
    await start();
    await pick('region');
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('columns');
    await pick('category');
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('values');
    await pick('revenue', '[data-slot="0"]');
  }

  /**
   * Presses Tab until the focused control has the given role and a name that matches. The Tab order
   * of a step depends on its choices, so the keyboard run names its stops and not their count.
   *
   * @param {string} role The role of the control.
   * @param {RegExp} name The pattern of its name.
   */
  async function tabTo(role: string, name: RegExp): Promise<void> {
    await expect(async() => {
      await pivot.page.keyboard.press('Tab');

      const focused = await pivot.focused();

      expect(focused.role).toBe(role);
      expect(focused.name).toMatch(name);
    }).toPass({ intervals: [0], timeout: 10_000 });
  }

  for (const fieldsUi of ['sidebar', 'toolbar'] as const) {
    test(`the ${fieldsUi} start prompt offers "Guide me" and "Start from scratch"`, async() => {
      await pivot.goto({ ...EMPTY, fieldsUi });

      await expect(pivot.startPrompt).toBeVisible();
      await expect(pivot.guideButton).toBeVisible();
      await expect(pivot.scratchButton).toBeVisible();

      await pivot.guideButton.click();
      await expect(pivot.page.getByRole('dialog', { name: 'Create a pivot table' })).toBeVisible();
      await pivot.expectWizardScreen('welcome');
      await pivot.wizardButton('Cancel').click();
      await expect(pivot.wizardDialog).toBeHidden();
      await expect(pivot.guideButton).toBeFocused();

      await pivot.scratchButton.click();
      await expect(pivot.startPrompt).toHaveCount(0);
      expect(await pivot.isPivotOn()).toBe(false);
    });
  }

  test('`wizard: false` shows the empty zones with no start prompt', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar', wizard: false });

    await expect(pivot.sidebar).toBeVisible();
    await expect(pivot.startPrompt).toHaveCount(0);
    await expect(pivot.fieldsUi.getByRole('button', { name: 'Guide me' })).toHaveCount(0);
    await expect(pivot.zone('rows')).toBeVisible();
  });

  test('without the Dialog plugin the prompt offers only "Start from scratch"', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar', dialog: false });

    await expect(pivot.scratchButton).toBeVisible();
    await expect(pivot.guideButton).toBeHidden();
  });

  test('a mouse run: the steps, the sketch, the preview, Finish, and the done notification', async({ page }) => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    expect(await layout()).toEqual({ rows: [], columns: [], values: [] });
    await start();
    await expect(pivot.wizardQuestion).toHaveText('What do you want to list down the side?');
    await expect(pivot.wizard.locator('.ht-pivot-wizard__step')).toHaveText('Step 1 of 3 · Down the side');
    await pick('region');
    await expect(pivot.wizardTable.locator('tbody th')).toHaveText(['Americas', 'Asia', 'Europe']);

    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('columns');
    await pick('category');
    await expect(pivot.wizardTable.locator('thead th')).toHaveText(['Category', 'Accessories', 'Bikes', 'Parts']);

    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('values');
    await pick('revenue', '[data-slot="0"]');
    await expect(pivot.wizard.getByRole('radio', { name: 'Total', exact: true })).toBeChecked();
    // The preview is a plain table with real numbers.
    await expect(pivot.wizard.locator('.ht-pivot-wizard__small-preview tbody td').first()).not.toHaveText('');
    // Nothing is applied before Finish.
    expect(await pivot.isPivotOn()).toBe(false);
    expect(await layout()).toEqual({ rows: [], columns: [], values: [] });

    await pivot.wizardButton('Finish').click();
    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.pivotView).toBeVisible();
    expect(await pivot.isPivotOn()).toBe(true);
    expect(await layout()).toEqual({
      rows: ['region'], columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }],
    });
    expect((await pivot.getPivotData()).map(row => row[0])).toEqual(expect.arrayContaining(['Americas', 'Asia', 'Europe']));
    // The fields UI is open with the layout, and has the focus.
    await expect(pivot.pills('rows')).toHaveText(['Region']);
    await expect(pivot.pivotSwitch).toBeFocused();
    await expect(pivot.toasts).toHaveCount(1);
    await expect(pivot.toasts.locator('.ht-notification__message')).toHaveText(DONE);
    await expect(page.locator('.ht-notification__stack--bottom-end .ht-notification__toast')).toHaveCount(1);
  });

  test('a keyboard-only run, with the roles and names of each stop', async({ page }) => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    await pivot.guideButton.focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog', { name: 'Create a pivot table' });

    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Create a pivot table', level: 2 })).toBeVisible();
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Start →' });
    await page.keyboard.press('Enter');
    await pivot.expectWizardScreen('rows');
    // A step change puts the focus on the question, and the progress line is announced.
    expect(await pivot.focused()).toEqual({ role: 'heading', name: 'What do you want to list down the side?' });
    await expect(pivot.politeRegion).toContainText('Step 1 of 3 · Down the side');
    await expect(dialog.getByRole('group', { name: 'Down the side', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'More fields', exact: true })).toHaveAttribute('aria-expanded', 'false');
    await expect(dialog.getByRole('region', { name: 'Sketch' })).toBeVisible();

    await tabTo('button', /^Region/);
    await page.keyboard.press('Space');
    await expect(pivot.wizardCard('region', '[data-level="0"]')).toHaveAttribute('aria-pressed', 'true');
    // The pick re-rendered the step; the focus is still on the card.
    expect((await pivot.focused()).name).toMatch(/^Region/);

    await tabTo('button', /Split it further$/);
    await page.keyboard.press('Enter');
    // The link is gone; the focus goes to the first card of the new level, not to the page.
    await expect(pivot.wizard.locator('[data-level="1"] .ht-pivot-wizard__card').first()).toBeFocused();
    await tabTo('button', /^Remove/);
    await page.keyboard.press('Enter');
    expect(await pivot.isFocusInside(pivot.wizard)).toBe(true);

    await tabTo('button', /^Next/);
    await page.keyboard.press('Enter');
    await pivot.expectWizardScreen('columns');
    expect(await pivot.focused()).toEqual({ role: 'heading', name: 'What do you want to compare side by side?' });
    await tabTo('button', /^Next/);
    await page.keyboard.press('Enter');
    await pivot.expectWizardScreen('values');

    await tabTo('button', /^Revenue/);
    await page.keyboard.press('Space');
    await tabTo('radio', /^Total$/);
    await page.keyboard.press('ArrowDown');
    await expect(dialog.getByRole('radio', { name: 'Average', exact: true })).toBeChecked();
    expect(await pivot.focused()).toEqual({ role: 'radio', name: 'Average' });
    await expect(dialog.getByRole('group', { name: 'How should we add it up?' })).toBeVisible();
    await expect(dialog.getByRole('group', { name: 'Show it as' })).toBeVisible();
    await expect(dialog.getByRole('region', { name: 'Preview' })).toBeVisible();

    // Tab stays inside the dialog: after Finish come the close button and the choices again.
    await tabTo('button', /^Finish$/);
    await page.keyboard.press('Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Close' });
    await page.keyboard.press('Shift+Tab');
    expect(await pivot.focused()).toEqual({ role: 'button', name: 'Finish' });

    await page.keyboard.press('Enter');
    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.pivotView).toBeVisible();
    expect(await layout()).toEqual({
      rows: ['region'], columns: [], values: [{ field: 'revenue', aggregation: 'avg' }],
    });
    expect(await pivot.focused()).toEqual({ role: 'switch', name: 'Pivot' });
    await expect(pivot.toasts.locator('.ht-notification__message')).toHaveText(DONE);
  });

  test('Back and Next keep the answers of each step', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'toolbar' });

    await toNumbers();
    await pivot.wizard.getByRole('radio', { name: 'Average', exact: true }).check();
    await pivot.wizardButton('← Back').click();
    await pivot.expectWizardScreen('columns');
    await expect(pivot.wizardCard('category', '[data-level="0"]')).toHaveAttribute('aria-pressed', 'true');
    await pivot.wizardButton('← Back').click();
    await pivot.expectWizardScreen('rows');
    await expect(pivot.wizardCard('region', '[data-level="0"]')).toHaveAttribute('aria-pressed', 'true');
    await pivot.wizardButton('← Back').click();
    await pivot.expectWizardScreen('welcome');

    await pivot.wizardButton('Start →').click();
    await pivot.wizardButton('Next →').click();
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('values');
    await expect(pivot.wizardCard('revenue', '[data-slot="0"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(pivot.wizard.getByRole('radio', { name: 'Average', exact: true })).toBeChecked();
    await pivot.wizardButton('Finish').click();
    await expect(pivot.wizardDialog).toBeHidden();
    expect(await layout()).toEqual({
      rows: ['region'], columns: ['category'], values: [{ field: 'revenue', aggregation: 'avg' }],
    });
  });

  test('the aside swaps the side and the top in the draft; Finish applies the swap', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    await toNumbers();
    await pivot.wizardButton('Swap the side and the top').click();
    await pivot.expectWizardScreen('values');
    expect(await pivot.isPivotOn()).toBe(false);
    await pivot.wizardButton('Finish').click();
    await expect(pivot.wizardDialog).toBeHidden();
    expect(await layout()).toEqual({
      rows: ['category'], columns: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }],
    });
  });

  test('Cancel mid-way changes nothing and returns the focus to "Guide me"', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    await toNumbers();
    await pivot.wizardButton('Cancel').click();
    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.guideButton).toBeFocused();
    expect(await pivot.isPivotOn()).toBe(false);
    expect(await layout()).toEqual({ rows: [], columns: [], values: [] });
    await expect(pivot.toasts).toHaveCount(0);
    // The next run starts on Welcome again, with no answer kept.
    await start();
    await expect(pivot.wizardCard('region', '[data-level="0"]')).toHaveAttribute('aria-pressed', 'false');
  });

  test('Escape closes the wizard from the question, from a re-rendered card, and from the close button', async({ page }) => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'toolbar' });

    // The focus is on the question heading, which is not a control.
    await start();
    await expect(pivot.wizardQuestion).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.guideButton).toBeFocused();

    // The pick replaced every node of the step.
    await start();
    await pivot.wizardCard('region', '[data-level="0"]').focus();
    await page.keyboard.press('Space');
    await expect(pivot.wizardCard('region', '[data-level="0"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.guideButton).toBeFocused();

    await start();
    await pivot.wizardButton('Close').click();
    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.guideButton).toBeFocused();
    expect(await layout()).toEqual({ rows: [], columns: [], values: [] });
    expect(await pivot.isPivotOn()).toBe(false);
  });

  test('across the top alone needs a number: Finish and Next stay off with a hint until one is picked', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    await start();
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('columns');
    await pick('category');
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('values');

    const hint = pivot.wizard.locator('.ht-pivot-wizard__footer-hint');

    await expect(pivot.wizardButton('Finish')).toBeDisabled();
    await expect(pivot.wizardButton('Next →')).toBeDisabled();
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(NEED_NUMBER);
    await expect(pivot.wizardButton('Finish')).toHaveAccessibleDescription(NEED_NUMBER);
    await expect(pivot.politeRegion).toContainText(NEED_NUMBER);

    await pick('revenue', '[data-slot="0"]');
    await expect(hint).toHaveCount(0);
    await expect(pivot.wizardButton('Next →')).toBeEnabled();
    await pivot.wizardButton('Finish').click();
    await expect(pivot.wizardDialog).toBeHidden();
    expect(await layout()).toEqual({
      rows: [], columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }],
    });
  });

  test('step 4: a checklist filters, Escape in its search clears the search first, and a total row goes', async({ page }) => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    await toNumbers();
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('filters');
    await expect(pivot.wizard.locator('.ht-pivot-wizard__section-title')).toHaveText(['Narrow down', 'Totals']);
    await pivot.wizardCard('country', '[data-section="filters"]').click();

    const search = pivot.wizard.locator('[data-filter="country"] input.ht-pivot-wizard__search, ' +
      '[data-filter="country"] .ht-pivot-wizard__search input');
    const shown = pivot.wizard.locator('[data-filter="country"] .ht-pivot-wizard__check:visible');

    await search.fill('bra');
    await expect(shown).toHaveText(['Brazil']);
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(shown).not.toHaveCount(1);
    await expect(pivot.wizardDialog).toBeVisible();

    await pivot.wizard.getByRole('checkbox', { name: 'Brazil', exact: true }).uncheck();
    await pivot.wizard.getByRole('checkbox', { name: 'Show a total row', exact: true }).uncheck();
    await expect(pivot.wizardTable.locator('tbody th').filter({ hasText: 'Grand total' })).toHaveCount(0);
    await pivot.wizardButton('Finish').click();
    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.pivotView).toBeVisible();
    expect((await pivot.getPivotData()).map(row => row[0])).not.toContain('Grand total');
    expect(await page.evaluate(() => (window as unknown as { hot: { getDataAtProp(prop: string): unknown[] } })
      .hot.getDataAtProp('country'))).not.toContain('Brazil');

    // An empty search hands Escape to the dialog.
    await page.evaluate(() => (window as unknown as { hot: { getPlugin(key: string): { _startWizard(): void } } })
      .hot.getPlugin('pivot')._startWizard());
    await pivot.expectWizardScreen('rows');
    await pivot.wizard.locator('.ht-pivot-wizard__dot[data-step="filters"]').click();
    await pivot.expectWizardScreen('filters');
    await pivot.wizard.locator('[data-filter="country"]').locator('input[type="search"], input[type="text"]')
      .first().press('Escape');
    await expect(pivot.wizardDialog).toBeHidden();
  });

  test('Order date down the side is grouped by year, quarter, and month', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    await start();
    await pick('orderDate');

    const units = pivot.wizard.locator('.ht-pivot-wizard__date-unit');

    await expect(units).toHaveText(['Year', 'Quarter', 'Month', 'Day']);
    await expect(units.filter({ hasText: 'Year' })).toHaveAttribute('aria-pressed', 'true');
    await expect(units.filter({ hasText: 'Day' })).toHaveAttribute('aria-pressed', 'false');
    await pivot.wizardButton('Next →').click();
    await pivot.wizardButton('Next →').click();
    await pivot.expectWizardScreen('values');
    await pick('revenue', '[data-slot="0"]');
    await pivot.wizardButton('Finish').click();
    await expect(pivot.wizardDialog).toBeHidden();
    expect(await pivot.getConfig()).toMatchObject({
      rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'],
      dateGroups: { orderDate: ['years', 'quarters', 'months'] },
    });
  });

  test('the preview stays in view while the choices scroll, and fits beside them', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    await start();
    await pick('region');
    await pivot.wizardButton('+ Split it further').click();
    await pick('country', '[data-level="1"]');
    await pivot.wizardButton('Next →').click();
    await pick('category');
    await pivot.wizardButton('Next →').click();
    await pick('revenue', '[data-slot="0"]');
    await pivot.wizard.locator('.ht-pivot-wizard__add-number').click();
    await pick('units', '[data-slot="1"]');

    const body = pivot.wizard.locator('.ht-pivot-wizard__body');
    const table = pivot.wizard.locator('.ht-pivot-wizard__small-preview');

    await expect(table).toBeVisible();
    await body.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    expect(await body.evaluate(node => node.scrollTop)).toBeGreaterThan(0);

    const view = await pivot.boxOf(body);
    const box = await pivot.boxOf(table);

    // The aside is sticky: as much of the table as the body has room for is in view. In a short grid a
    // theme with tall rows (horizon) gives the body less room than the table needs, and the rest scrolls.
    // The room of the body less the aside's own padding and its swap button row above the table.
    const room = view.height - ASIDE_CHROME_PX;
    const overlap = Math.min(box.bottom, view.bottom) - Math.max(box.top, view.top);

    expect(overlap).toBeGreaterThanOrEqual(Math.min(box.height, room));
    expect(box.right).toBeLessThanOrEqual(view.right + 1);
    expect(box.left).toBeGreaterThanOrEqual(view.left - 1);
  });

  test('the dialog stays inside the grid and the footer buttons are in view', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar' });

    await toNumbers();

    const wrapper = await pivot.boxOf(pivot.wrapper);
    const content = await pivot.boxOf(pivot.wizard);
    const finish = await pivot.boxOf(pivot.wizardButton('Finish'));

    expect(content.top).toBeGreaterThanOrEqual(wrapper.top);
    expect(content.bottom).toBeLessThanOrEqual(wrapper.bottom + 1);
    expect(content.left).toBeGreaterThanOrEqual(wrapper.left);
    expect(content.right).toBeLessThanOrEqual(wrapper.right + 1);
    expect(finish.bottom).toBeLessThanOrEqual(content.bottom);
  });

  test('RTL: the wizard mirrors, runs to Finish, and applies the layout', async() => {
    await pivot.goto({ ...EMPTY, fieldsUi: 'sidebar', rtl: true });

    await toNumbers();

    const main = await pivot.boxOf(pivot.wizard.locator('.ht-pivot-wizard__main'));
    const aside = await pivot.boxOf(pivot.wizard.locator('.ht-pivot-wizard__aside'));
    const cancel = await pivot.boxOf(pivot.wizardButton('Cancel'));
    const finish = await pivot.boxOf(pivot.wizardButton('Finish'));

    // The choices are at the inline start (the right), the preview beside them; Finish is at the inline end.
    expect(main.left).toBeGreaterThanOrEqual(aside.right - 1);
    expect(finish.right).toBeLessThanOrEqual(cancel.left);

    await pivot.wizardButton('Finish').click();
    await expect(pivot.wizardDialog).toBeHidden();
    await expect(pivot.pivotView).toBeVisible();
    expect(await layout()).toEqual({
      rows: ['region'], columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }],
    });
    await expect(pivot.toasts.locator('.ht-notification__message')).toHaveText(DONE);
  });

  test('the context menu entry and `showPivot()` show the view without the wizard', async({ page }) => {
    await pivot.goto({ fieldsUi: 'sidebar', dialog: true, contextMenu: true });

    await page.evaluate(() => (window as unknown as { hot: { getPlugin(key: string): { showPivot(): void } } })
      .hot.getPlugin('pivot').showPivot());
    await expect(pivot.pivotView).toBeVisible();
    await expect(pivot.wizardDialog).toHaveCount(0);
  });
});
