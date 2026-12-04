import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { EditorListA11yPage } from '../fixtures/pages/EditorListA11yPage';
import type { Page } from '@playwright/test';

/**
 * Once the multi-select editor holds `maxSelections` options, the unchecked ones are blocked. A blocked
 * option stays reachable with the arrow keys, says it is unavailable (`aria-disabled`), looks unavailable,
 * and never toggles, from Space, Enter, or a click. Reaching the limit with a check is announced once,
 * through the polite live region; opening an editor that is full already announces nothing, and so does
 * a grid with `ariaTags: false`, which writes no `aria-disabled` either but still blocks and dims.
 *
 * The fixture lists `Alpha`, `Alfa` and `Alto`, and seeds cell (0, 0) with `['Alpha']`. The announcer
 * writes 100 ms after it is called, so the cases run the page on a fake clock: a write the code scheduled
 * has run by the time the log is read, which is what lets a case assert that a key press announced nothing.
 */
const LIMIT_MESSAGE = 'Selection limit of 2 reached. Uncheck an option to select another.';

async function setCellOption(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(([optionKey, optionValue]) => {
    (window as unknown as { hot: { setCellMeta(row: number, col: number, key: string, value: unknown): void } })
      .hot.setCellMeta(0, 0, optionKey as string, optionValue);
  }, [key, value]);
}

/**
 * Counts the `change` events of the option with the given value, from now on. The listener sits on the
 * document, so it keeps counting when the list draws its rows again.
 */
async function countOptionChanges(page: Page, value: string): Promise<void> {
  await page.evaluate((optionValue) => {
    const counter = window as unknown as { optionChanges: number };

    counter.optionChanges = 0;
    document.addEventListener('change', (event) => {
      if ((event.target as HTMLElement).dataset?.value === optionValue) {
        counter.optionChanges += 1;
      }
    }, true);
  }, value);
}

async function optionChanges(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { optionChanges: number }).optionChanges);
}

test.describe('multi-select maxSelections', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: EditorListA11yPage;

  /**
   * Opens the editor on cell (0, 0) with the given limit and moves the focus to the "Alfa" option.
   */
  async function openAtAlfa(page: Page, maxSelections: number, enterCommits = true): Promise<void> {
    await grid.goto();
    await setCellOption(page, 'maxSelections', maxSelections);
    await setCellOption(page, 'enterCommits', enterCommits);
    await grid.startAnnouncementLog();
    await page.clock.install();
    await grid.openEditorAt(0, 0);
    await page.clock.runFor(1000);
    await expect(grid.multiSelectOptions()).toHaveText(['Alpha', 'Alfa', 'Alto']);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('checkbox', { name: 'Alfa', exact: true })).toBeFocused();
  }

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorListA11yPage(page, theme, bundle, 'multiselect');
  });

  test('blocks and announces the other options once a check reaches the limit', async({ page }) => {
    await openAtAlfa(page, 2);
    const alfa = page.getByRole('checkbox', { name: 'Alfa', exact: true });
    const alto = page.getByRole('checkbox', { name: 'Alto', exact: true });

    await expect(alto).toBeEnabled();

    await page.keyboard.press('Space');
    await page.clock.runFor(1000);

    await expect(alfa).toBeChecked();
    await expect(alfa).toBeEnabled();
    await expect(alto).toBeDisabled();
    await expect(alto).toHaveAttribute('aria-disabled', 'true');
    await expect(alto).toHaveAttribute('data-ht-disabled', '');
    // The legacy attribute stays for custom stylesheets.
    await expect(alto).toHaveAttribute('data-disabled', 'true');
    expect(await grid.announcements()).toEqual([LIMIT_MESSAGE]);
    await expect(grid.politeRegion).toHaveText(LIMIT_MESSAGE);
  });

  test('keeps a blocked option reachable and unchecked by Space and a click', async({ page }) => {
    await openAtAlfa(page, 2);
    await page.keyboard.press('Space');
    await page.clock.runFor(1000);

    const alto = page.getByRole('checkbox', { name: 'Alto', exact: true });

    await page.keyboard.press('ArrowDown');
    await expect(alto).toBeFocused();
    await expect(alto).toBeDisabled();

    await page.keyboard.press('Space');
    await page.clock.runFor(1000);
    await expect(alto).not.toBeChecked();
    await expect(alto).toBeFocused();

    // Playwright refuses to press an element that reports itself disabled, or its label; a real pointer
    // still can.
    await alto.click({ force: true });
    await page.clock.runFor(1000);
    await expect(alto).not.toBeChecked();

    await page.locator('.ht-multi-select-editor label', { hasText: 'Alto' }).click({ force: true });
    await page.clock.runFor(1000);
    await expect(alto).not.toBeChecked();

    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.dataAtCell(0, 0)).toBe('Alpha, Alfa');
    // Only the check that reached the limit was announced.
    expect(await grid.announcements()).toEqual([LIMIT_MESSAGE]);
  });

  test('keeps a blocked option unchecked by Enter with enterCommits: false', async({ page }) => {
    // With `enterCommits: false`, Enter toggles the focused option instead of closing the editor.
    await openAtAlfa(page, 2, false);
    await page.keyboard.press('Enter');
    await page.clock.runFor(1000);

    const alfa = page.getByRole('checkbox', { name: 'Alfa', exact: true });
    const alto = page.getByRole('checkbox', { name: 'Alto', exact: true });

    await expect(alfa).toBeChecked();
    await page.keyboard.press('ArrowDown');
    await expect(alto).toBeFocused();
    await expect(alto).toBeDisabled();
    await countOptionChanges(page, 'Alto');

    await page.keyboard.press('Enter');
    await page.clock.runFor(1000);
    await expect(alto).not.toBeChecked();
    // Enter never toggles a blocked option, so no `change` reaches it to be reverted.
    expect(await optionChanges(page)).toBe(0);

    // Space has no effect in this mode, a blocked option included.
    await page.keyboard.press('Space');
    await page.clock.runFor(1000);
    await expect(alto).not.toBeChecked();

    expect(await grid.isEditorOpened()).toBe(true);
    expect(await grid.dataAtCell(0, 0)).toBe('Alpha, Alfa');
    expect(await grid.announcements()).toEqual([LIMIT_MESSAGE]);
  });

  test('enables the blocked options again when a check is removed, without an announcement', async({ page }) => {
    await openAtAlfa(page, 2);
    const alto = page.getByRole('checkbox', { name: 'Alto', exact: true });

    await page.keyboard.press('Space');
    await page.clock.runFor(1000);
    await expect(alto).toBeDisabled();

    await page.keyboard.press('Space');
    await page.clock.runFor(1000);

    await expect(alto).toBeEnabled();
    await expect(alto).not.toHaveAttribute('aria-disabled');
    await expect(alto).not.toHaveAttribute('data-ht-disabled');
    await expect(alto).toHaveAttribute('data-disabled', 'false');
    expect(await grid.announcements()).toEqual([LIMIT_MESSAGE]);
  });

  test('drops the limit message when a check is removed before it is written', async({ page }) => {
    await openAtAlfa(page, 2);
    const alto = page.getByRole('checkbox', { name: 'Alto', exact: true });

    // The announcer writes 100 ms after the call; the second Space lands first, on the stopped clock.
    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    await page.clock.runFor(1000);

    await expect(alto).toBeEnabled();
    expect(await grid.announcements()).toEqual([]);
  });

  test('drops the limit message when the editor closes before it is written', async({ page }) => {
    await openAtAlfa(page, 2);

    await page.keyboard.press('Space');
    await page.keyboard.press('Escape');
    await page.clock.runFor(1000);

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.announcements()).toEqual([]);
  });

  test('announces nothing when the check that reaches the limit closes the editor', async({ page }) => {
    await openAtAlfa(page, 2);
    await page.evaluate(() => {
      const { hot } = window as unknown as {
        hot: {
          setCellMeta(row: number, col: number, key: string, value: unknown): void;
          addHookOnce(name: string, callback: () => void): void;
          alter(action: string, index: number): void;
          setDataAtCell(row: number, col: number, value: unknown): void;
        };
      };

      // No validator, so the write and its `beforeChange` run at once, inside the check.
      hot.setCellMeta(0, 0, 'validator', null);
      // Row 1 takes the edited cell's place, and the editor is prepared for it inside the removal. It holds
      // as many values as its limit, so the check that is still running would find the limit reached.
      hot.setCellMeta(1, 0, 'maxSelections', 2);
      hot.setDataAtCell(1, 0, ['Alpha', 'Alto']);
      // Removing the edited row closes the editor before the check reaches the limit.
      hot.addHookOnce('beforeChange', () => hot.alter('remove_row', 0));
    });

    await page.keyboard.press('Space');
    await page.clock.runFor(1000);

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.announcements()).toEqual([]);
  });

  test('announces nothing when the editor opens full, and keeps a search full', async({ page }) => {
    await openAtAlfa(page, 1);
    const alfa = page.getByRole('checkbox', { name: 'Alfa', exact: true });

    await expect(alfa).toBeDisabled();
    await expect(page.getByRole('checkbox', { name: 'Alpha', exact: true })).toBeEnabled();

    // A search draws the options again: the ones it keeps are still blocked.
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(grid.multiSelectSearch()).toBeFocused();
    await page.keyboard.type('lt');
    await page.clock.runFor(1000);
    await expect(grid.multiSelectOptions()).toHaveText(['Alto']);
    await expect(page.getByRole('checkbox', { name: 'Alto', exact: true })).toBeDisabled();

    // The search is announced; the full state is not.
    expect(await grid.announcements()).toEqual(['1 choice available: Alto']);
  });
});

test.describe('multi-select maxSelections with ariaTags: false', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('blocks the options without ARIA and announces nothing', async({ page, theme, bundle }) => {
    const grid = new EditorListA11yPage(page, theme, bundle, 'multiselect');

    await grid.goto({ ariaTags: false });
    await setCellOption(page, 'maxSelections', 2);
    await grid.startAnnouncementLog();
    await page.clock.install();
    // A press on the cell, not `selectCell()`: with `ariaTags: false` a cell takes no focus from the API.
    await grid.clickCell(0, 0);
    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.clock.runFor(1000);

    const alfa = page.locator('.ht-multi-select-editor input[data-value="Alfa"]');
    const alto = page.locator('.ht-multi-select-editor input[data-value="Alto"]');

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(alfa).toBeFocused();
    await page.keyboard.press('Space');
    await page.clock.runFor(1000);
    await expect(alfa).toBeChecked();

    await expect(alto).toHaveAttribute('data-ht-disabled', '');
    await expect(alto).toHaveAttribute('data-disabled', 'true');
    await expect(alto).not.toHaveAttribute('aria-disabled');

    await page.keyboard.press('ArrowDown');
    await expect(alto).toBeFocused();
    await page.keyboard.press('Space');
    await page.clock.runFor(1000);
    await expect(alto).not.toBeChecked();

    await alto.click();
    await page.clock.runFor(1000);
    await expect(alto).not.toBeChecked();

    expect(await grid.dataAtCell(0, 0)).toBe('Alpha, Alfa');
    expect(await grid.announcements()).toEqual([]);
  });
});
