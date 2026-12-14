import { expect, type Page } from '@playwright/test';

export async function typeInSearch(page: Page, text: string) {
  await page.locator('#ht-multi-select-editor-search-input').fill(text);
}

export function searchField(): HTMLInputElement | null {
  return document.getElementById('ht-multi-select-editor-search-input') as HTMLInputElement | null;
}

export async function expectSearchFocused(page: Page) {
  await expect(page.locator('.ht-multi-select-editor-search-input')).toBeFocused();
}

export function searchFieldFormatted(): HTMLElement | null {
  return document.getElementById(
    'ht-multi-select-editor-search-input',
  );
}

export async function clearSearch(page: Page) {
  await page.locator('id=ht-multi-select-editor-search-input').clear();
}
