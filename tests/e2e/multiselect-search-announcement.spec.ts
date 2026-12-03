import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { EditorListA11yPage } from '../fixtures/pages/EditorListA11yPage';

/**
 * Typing in the multi-select editor's search field narrows its option list, and the focus stays in the
 * field, so nothing the list does reaches a screen reader on its own. The editor says how many options
 * are left, and the first of them, through the polite live region: once per keystroke that changed the
 * list (an editor opened by typing a character counts that character), never on a plain open, and
 * never with `ariaTags: false`. A search that matches nothing shows a "No results found" text in the
 * list and announces it once, as the text appears.
 *
 * The fixture lists `Alpha`, `Alfa` and `Alto`, and seeds cell (0, 0) with `['Alpha']`. The announcer
 * writes 100 ms after it is called, so the cases run the page on a fake clock: a write the code
 * scheduled has run by the time the log is read, which is what lets a case assert that a keystroke
 * announced nothing.
 */
test.describe('multi-select search announcement', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: EditorListA11yPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorListA11yPage(page, theme, bundle, 'multiselect');

    await grid.goto();
    await grid.startAnnouncementLog();
    await page.clock.install();
    await grid.openEditorAt(0, 0);
    await page.clock.runFor(1000);
    await expect(grid.multiSelectSearch()).toBeFocused();
    await expect(grid.multiSelectOptions()).toHaveText(['Alpha', 'Alfa', 'Alto']);
  });

  test('announces the options left after each keystroke that changes the list', async({ page }) => {
    // `a` and `al` match all three options: the list does not change.
    await page.keyboard.type('a');
    await page.clock.runFor(1000);
    await page.keyboard.type('l');
    await page.clock.runFor(1000);
    await expect(grid.multiSelectOptions()).toHaveCount(3);

    await page.keyboard.type('p');
    await page.clock.runFor(1000);
    await expect(grid.multiSelectOptions()).toHaveText(['Alpha']);

    await page.keyboard.press('Backspace');
    await page.clock.runFor(1000);
    await expect(grid.multiSelectOptions()).toHaveCount(3);

    // Opening the editor and the two keystrokes that left the list as it was announce nothing.
    expect(await grid.announcements()).toEqual([
      '1 choice available: Alpha',
      '3 choices available. First: Alpha',
    ]);
    await expect(grid.politeRegion).toHaveText('3 choices available. First: Alpha');
    await expect(grid.multiSelectNoResults()).toBeHidden();
  });

  test('shows and announces "No results found" for a search that matches nothing', async({ page }) => {
    await page.keyboard.type('z');
    await page.clock.runFor(1000);

    await expect(grid.multiSelectOptions()).toHaveCount(0);
    await expect(grid.multiSelectNoResults()).toBeVisible();
    await expect(grid.multiSelectNoResults()).toHaveText('No results found');

    // A second keystroke that still matches nothing leaves the list as it was.
    await page.keyboard.type('z');
    await page.clock.runFor(1000);
    await expect(grid.multiSelectNoResults()).toBeVisible();

    // ArrowDown from the field has no option to move to, and must leave the focus in the field.
    await page.keyboard.press('ArrowDown');
    await expect(grid.multiSelectSearch()).toBeFocused();

    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.clock.runFor(1000);

    await expect(grid.multiSelectOptions()).toHaveText(['Alpha', 'Alfa', 'Alto']);
    await expect(grid.multiSelectNoResults()).toBeHidden();
    expect(await grid.announcements()).toEqual([
      'No results found',
      '3 choices available. First: Alpha',
    ]);
  });

  test('announces nothing when the editor closes before the announcement is written', async({ page }) => {
    // The announcer writes 100 ms after the keystroke; Escape lands before that, on the stopped clock.
    await page.keyboard.type('p');
    await page.keyboard.press('Escape');
    await page.clock.runFor(1000);

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.announcements()).toEqual([]);
    await expect(grid.politeRegion).toHaveText('');

    // The positive control: the same keystroke in an editor left open is announced.
    await grid.openEditorAt(0, 0);
    await page.clock.runFor(1000);
    await page.keyboard.type('p');
    await page.clock.runFor(1000);

    expect(await grid.announcements()).toEqual(['1 choice available: Alpha']);
  });

  test('shows and announces "No results found" in the grid\'s language', async({ page }) => {
    await grid.cancelEditor();
    await page.evaluate(() => {
      const { languages } = (window as unknown as {
        Handsontable: { languages: {
          getLanguageDictionary(code: string): Record<string, unknown>;
          registerLanguageDictionary(dictionary: Record<string, unknown>): void;
        } };
      }).Handsontable;

      languages.registerLanguageDictionary({
        ...languages.getLanguageDictionary('en-US'),
        languageCode: 'xx-XX',
        'Editor:labels.multiSelectNoResults': 'Nothing matches',
      });
      (window as unknown as { hot: { updateSettings(settings: object): void } })
        .hot.updateSettings({ language: 'xx-XX' });
    });
    await grid.openEditorAt(0, 0);
    await page.clock.runFor(1000);

    await page.keyboard.type('z');
    await page.clock.runFor(1000);

    await expect(grid.multiSelectNoResults()).toHaveText('Nothing matches');
    expect(await grid.announcements()).toEqual(['Nothing matches']);
  });

  test('hides the "No results found" text when the editor opens again', async({ page }) => {
    await page.keyboard.type('zzz');
    await page.clock.runFor(1000);
    await expect(grid.multiSelectNoResults()).toBeVisible();

    await grid.cancelEditor();
    await grid.openEditorAt(0, 0);
    await page.clock.runFor(1000);

    await expect(grid.multiSelectOptions()).toHaveText(['Alpha', 'Alfa', 'Alto']);
    await expect(grid.multiSelectNoResults()).toBeHidden();
  });
});

test.describe('multi-select search announcement on an editor opened by typing', {
  tag: [THEMES_TAG, CROSS_BROWSER_TAG],
}, () => {
  let grid: EditorListA11yPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorListA11yPage(page, theme, bundle, 'multiselect');

    await grid.goto();
    await grid.startAnnouncementLog();
    await page.clock.install();
    await grid.selectCell(0, 0);
  });

  test('announces the options the typed character leaves', async({ page }) => {
    await page.keyboard.press('p');
    await page.clock.runFor(1000);

    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await expect(grid.multiSelectSearch()).toBeFocused();
    await expect(grid.multiSelectSearch()).toHaveValue('p');
    await expect(grid.multiSelectOptions()).toHaveText(['Alpha']);
    expect(await grid.announcements()).toEqual(['1 choice available: Alpha']);
  });

  test('shows and announces "No results found" when the typed character matches nothing', async({ page }) => {
    await page.keyboard.press('z');
    await page.clock.runFor(1000);

    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await expect(grid.multiSelectSearch()).toHaveValue('z');
    await expect(grid.multiSelectOptions()).toHaveCount(0);
    await expect(grid.multiSelectNoResults()).toBeVisible();
    expect(await grid.announcements()).toEqual(['No results found']);
  });
});

test.describe('multi-select search announcement with an empty source', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('announces "No results found" once, as the text appears', async({ page, theme, bundle }) => {
    const grid = new EditorListA11yPage(page, theme, bundle, 'multiselect');

    await grid.goto();
    await page.evaluate(() => {
      (window as unknown as { hot: { setCellMeta(row: number, col: number, key: string, value: unknown): void } })
        .hot.setCellMeta(0, 0, 'source', []);
    });
    await grid.startAnnouncementLog();
    await page.clock.install();
    await grid.openEditorAt(0, 0);
    await page.clock.runFor(1000);
    await expect(grid.multiSelectOptions()).toHaveCount(0);
    // An empty list with no search typed shows no text: nothing was searched for yet.
    await expect(grid.multiSelectNoResults()).toBeHidden();

    await page.keyboard.type('a');
    await page.clock.runFor(1000);
    await expect(grid.multiSelectNoResults()).toBeVisible();

    await page.keyboard.type('b');
    await page.clock.runFor(1000);

    // The list was empty before the first keystroke too, so the text appearing is what is announced.
    expect(await grid.announcements()).toEqual(['No results found']);
  });
});

test.describe('multi-select search announcement with ariaTags: false', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('announces nothing and still shows "No results found"', async({ page, theme, bundle }) => {
    const grid = new EditorListA11yPage(page, theme, bundle, 'multiselect');

    await grid.goto({ ariaTags: false });
    await grid.startAnnouncementLog();
    await page.clock.install();
    await grid.openEditorAt(0, 0);
    await page.clock.runFor(1000);
    await expect(grid.multiSelectOptions()).toHaveCount(3);

    await page.keyboard.type('p');
    await page.clock.runFor(1000);
    await expect(grid.multiSelectOptions()).toHaveText(['Alpha']);

    await page.keyboard.type('z');
    await page.clock.runFor(1000);

    // The visible text is not ARIA, so it shows whatever `ariaTags` says.
    await expect(grid.multiSelectNoResults()).toBeVisible();
    expect(await grid.announcements()).toEqual([]);
  });
});
