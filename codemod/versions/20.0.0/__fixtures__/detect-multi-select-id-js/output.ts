import { expect, type Page } from '@playwright/test';

export async function typeInSearch(page: Page, text: string) {
  // TODO(handsontable-codemod 20.0.0/multi-select-search-field-id): Select the multi-select editor's search field by its ht-multi-select-editor-search-input class... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-has-an-id-per-grid
  await page.locator('#ht-multi-select-editor-search-input').fill(text);
}

export function searchField(): HTMLInputElement | null {
  // TODO(handsontable-codemod 20.0.0/multi-select-search-field-id): Select the multi-select editor's search field by its ht-multi-select-editor-search-input class... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-has-an-id-per-grid
  return document.getElementById('ht-multi-select-editor-search-input') as HTMLInputElement | null;
}

export async function expectSearchFocused(page: Page) {
  await expect(page.locator('.ht-multi-select-editor-search-input')).toBeFocused();
}

export function searchFieldFormatted(): HTMLElement | null {
  // TODO(handsontable-codemod 20.0.0/multi-select-search-field-id): Select the multi-select editor's search field by its ht-multi-select-editor-search-input class... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-has-an-id-per-grid
  return document.getElementById(
    'ht-multi-select-editor-search-input',
  );
}

export async function clearSearch(page: Page) {
  // TODO(handsontable-codemod 20.0.0/multi-select-search-field-id): Select the multi-select editor's search field by its ht-multi-select-editor-search-input class... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-has-an-id-per-grid
  await page.locator('id=ht-multi-select-editor-search-input').clear();
}
