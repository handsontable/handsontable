import { test, expect, THEMES_TAG } from '../fixtures/test';
import { EditorListMarkupPage } from '../fixtures/pages/EditorListMarkupPage';

const LIST_EDITORS = ['autocomplete', 'dropdown'] as const;
const CHOICES = ['alpha', 'beta', 'gamma'];
const HTML_CHOICES = ['<b>Bold</b> choice', 'plain choice', 'other choice'];

/**
 * The markup of the editor lists. The `autocomplete` and `dropdown` editors are a text field with a popup of
 * `ul` and `li` elements, not a nested grid: this pins the elements, the roles, the choices written as markup
 * with `allowHtml`, the absence of every ARIA attribute with `ariaTags: false`, the legacy class names every
 * text-based editor keeps, the ignored `handsontable` option, and the members the editors dropped.
 */
test.describe('editor list markup', { tag: THEMES_TAG }, () => {
  let grid: EditorListMarkupPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new EditorListMarkupPage(page, theme, bundle);
    await grid.goto();
  });

  for (const type of LIST_EDITORS) {
    test.describe(`${type} list`, () => {
      test('is a ul of li options with the listbox and option roles, and no nested grid', async() => {
        await grid.buildGrid({ columns: [{ type, source: CHOICES }] });
        await grid.openListOf(0, 0, CHOICES.length);

        await expect(grid.listbox).toHaveCount(1);
        await expect(grid.listbox).toHaveAttribute('role', 'listbox');
        await expect(grid.options).toHaveCount(CHOICES.length);

        for (const [index, choice] of CHOICES.entries()) {
          await expect(grid.options.nth(index)).toHaveAttribute('role', 'option');
          await expect(grid.options.nth(index)).toHaveText(choice);
        }

        // The options are direct `li` children of the `ul`, not rows of a table.
        await expect(grid.listbox.locator('> li')).toHaveCount(CHOICES.length);
        await expect(grid.holder.locator('table')).toHaveCount(0);
        await expect(grid.holder.locator('.handsontableEditor')).toHaveCount(0);
      });

      test('has a combobox field that controls the list', async() => {
        await grid.buildGrid({ columns: [{ type, source: CHOICES }] });
        await grid.openListOf(0, 0, CHOICES.length);

        await expect(grid.field).toHaveAttribute('role', 'combobox');
        await expect(grid.field).toHaveAttribute('aria-expanded', 'true');

        const listId = await grid.listbox.getAttribute('id');

        expect(listId, 'the list has an id').toBeTruthy();
        await expect(grid.field).toHaveAttribute('aria-controls', listId!);
      });

      test('marks the current option with data-ht-active and aria-selected', async({ page }) => {
        await grid.buildGrid({ columns: [{ type, source: CHOICES }] });
        await grid.openListOf(0, 0, CHOICES.length);

        await page.keyboard.press('ArrowDown');
        await expect(grid.options.nth(0)).toHaveAttribute('data-ht-active', '');
        await expect(grid.options.nth(0)).toHaveAttribute('aria-selected', 'true');
        await expect(grid.field).toHaveAttribute('aria-activedescendant', (await grid.options.nth(0).getAttribute('id'))!);
        await expect(grid.listbox.locator('[data-ht-active]')).toHaveCount(1);
      });
    });

    test.describe(`${type} list with allowHtml`, () => {
      test('draws a choice as markup', async() => {
        await grid.buildGrid({ columns: [{ type, source: HTML_CHOICES, allowHtml: true }] });
        await grid.openListOf(0, 0, HTML_CHOICES.length);

        await expect(grid.options.nth(0).locator('b')).toHaveCount(1);
        await expect(grid.options.nth(0).locator('b')).toHaveText('Bold');
        await expect(grid.options.nth(0)).toHaveText('Bold choice');
        await expect(grid.options.nth(1).locator('b')).toHaveCount(0);
      });

      test('stores the source string of a choice picked with a click', async() => {
        await grid.buildGrid({ columns: [{ type, source: HTML_CHOICES, allowHtml: true }] });
        await grid.openListOf(0, 0, HTML_CHOICES.length);

        await grid.options.nth(0).click();

        await expect(grid.holder).toHaveCount(0);
        expect(await grid.valueOf(0, 0)).toBe(HTML_CHOICES[0]);
      });

      test('stores the source string of a choice picked with ArrowDown and Enter', async({ page }) => {
        await grid.buildGrid({ columns: [{ type, source: HTML_CHOICES, allowHtml: true }] });
        await grid.openListOf(0, 0, HTML_CHOICES.length);

        await page.keyboard.press('ArrowDown');
        await expect(grid.options.nth(0)).toHaveAttribute('data-ht-active', '');
        await page.keyboard.press('Enter');

        await expect(grid.holder).toHaveCount(0);
        expect(await grid.valueOf(0, 0)).toBe(HTML_CHOICES[0]);
      });
    });

    test.describe(`${type} list without allowHtml`, () => {
      test('draws the same choice as text, with its tags stripped', async() => {
        await grid.buildGrid({ columns: [{ type, source: HTML_CHOICES, allowHtml: false }] });
        await grid.openListOf(0, 0, HTML_CHOICES.length);

        await expect(grid.options.nth(0).locator('b')).toHaveCount(0);
        await expect(grid.options.nth(0).locator('*')).toHaveCount(0);
        await expect(grid.options.nth(0)).toHaveText('Bold choice');
      });
    });

    test.describe(`${type} list with ariaTags: false`, () => {
      test('writes no role and no aria attribute, and keeps opening, moving and picking', async({ page }) => {
        await grid.buildGrid({ ariaTags: false, columns: [{ type, source: CHOICES }] });
        await grid.openListOf(0, 0, CHOICES.length);

        expect(await grid.ariaAttributeNames(grid.field)).toEqual([]);
        expect(await grid.ariaAttributeNames(grid.listbox)).toEqual([]);
        expect(await grid.ariaAttributeNames(grid.options)).toEqual([]);

        await page.keyboard.press('ArrowDown');
        await expect(grid.options.nth(0)).toHaveAttribute('data-ht-active', '');
        await page.keyboard.press('ArrowDown');
        await expect(grid.options.nth(1)).toHaveAttribute('data-ht-active', '');
        await expect(grid.options.nth(0)).not.toHaveAttribute('data-ht-active', '');

        // Moving the current option writes no ARIA state either.
        expect(await grid.ariaAttributeNames(grid.field)).toEqual([]);
        expect(await grid.ariaAttributeNames(grid.options)).toEqual([]);

        await page.keyboard.press('Enter');

        await expect(grid.holder).toHaveCount(0);
        expect(await grid.valueOf(0, 0)).toBe(CHOICES[1]);
      });

      test('the same grid with ariaTags on writes them (the read can see ARIA)', async() => {
        await grid.buildGrid({ columns: [{ type, source: CHOICES }] });
        await grid.openListOf(0, 0, CHOICES.length);

        expect(await grid.ariaAttributeNames(grid.field)).toEqual(expect.arrayContaining(['role', 'aria-expanded']));
        expect(await grid.ariaAttributeNames(grid.listbox)).toContain('role');
        expect(await grid.ariaAttributeNames(grid.options)).toEqual(expect.arrayContaining(['role', 'aria-selected']));
      });
    });

    test.describe(`${type} list ignores the handsontable option`, () => {
      test('opens a ul with the choices of the source, not a nested grid', async() => {
        await grid.buildGrid({
          columns: [{
            type,
            source: CHOICES,
            handsontable: { data: [['nested one'], ['nested two']], colHeaders: ['Nested'], rowHeaders: true },
          }],
        });
        await grid.openListOf(0, 0, CHOICES.length);

        await expect(grid.listbox).toHaveCount(1);
        await expect(grid.holder.locator('.handsontableEditor')).toHaveCount(0);
        await expect(grid.holder.locator('table')).toHaveCount(0);

        for (const [index, choice] of CHOICES.entries()) {
          await expect(grid.options.nth(index)).toHaveText(choice);
        }
      });
    });

    test(`the ${type} editor has no htEditor, htContainer or htOptions`, async() => {
      await grid.buildGrid({ columns: [{ type, source: CHOICES, handsontable: { data: [['x']] } }] });
      await grid.openListOf(0, 0, CHOICES.length);

      expect(await grid.nestedGridMembers()).toEqual({
        htEditor: 'undefined',
        htContainer: 'undefined',
        htOptions: 'undefined',
      });
    });
  }

  test.describe('the handsontable cell type', () => {
    const NESTED = { data: [['nested one'], ['nested two']], colHeaders: false };

    test('still opens its nested grid', async() => {
      await grid.buildGrid({ columns: [{ type: 'handsontable', source: [], handsontable: NESTED }] });
      await grid.openEditorOf(0, 0);

      await expect(grid.nestedGrid).toBeVisible();
      await expect(grid.nestedGrid.locator('table').first()).toBeAttached();
      await expect(grid.holder.locator('ul.ht-listbox')).toHaveCount(0);
    });

    test('keeps htEditor, htContainer and htOptions on its editor', async() => {
      await grid.buildGrid({ columns: [{ type: 'handsontable', source: [], handsontable: NESTED }] });
      await grid.openEditorOf(0, 0);
      await expect(grid.nestedGrid).toBeVisible();

      expect(await grid.nestedGridMembers()).toEqual({
        htEditor: 'object',
        htContainer: 'object',
        htOptions: 'object',
      });
      expect(await grid.nestedGridMemberKinds()).toEqual({ container: true, grid: true });
    });
  });

  test.describe('legacy class names', () => {
    const CELL_TYPES = ['text', 'autocomplete', 'dropdown', 'password', 'handsontable'] as const;

    for (const type of CELL_TYPES) {
      test(`${type}: the holder and the field carry both generations of class names`, async({ page }) => {
        await grid.buildGrid({ columns: [{ type, source: CHOICES, handsontable: { data: [['x']] } }] });
        await grid.openEditorOf(0, 0);

        const holder = page.locator('.handsontableInputHolder:not(.ht_editor_hidden)');

        // One visible holder, matched by each name alone and by both together.
        await expect(holder).toHaveCount(1);
        await expect(page.locator('.ht-editor:not(.ht_editor_hidden)')).toHaveCount(1);
        await expect(page.locator('.ht-editor.handsontableInputHolder:not(.ht_editor_hidden)')).toHaveCount(1);

        await expect(holder.locator('.handsontableInput')).toHaveCount(1);
        await expect(holder.locator('.ht-editor__input')).toHaveCount(1);
        await expect(holder.locator('.ht-editor__input.handsontableInput')).toHaveCount(1);
        await expect(holder.locator('.ht-editor__input.handsontableInput')).toBeFocused();
      });
    }
  });
});
