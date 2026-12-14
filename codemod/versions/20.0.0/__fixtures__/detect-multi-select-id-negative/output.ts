// Handsontable multiselect helpers that already use the class or the per-grid id.
import type Handsontable from 'handsontable';

export function searchField(hot: Handsontable): HTMLInputElement | null {
  return hot.rootElement.querySelector('.ht-multi-select-editor-search-input');
}

export function searchFieldById(hot: Handsontable): HTMLElement | null {
  return document.getElementById(`${hot.guid}-ht-multi-select-editor-search-input`);
}

export function isSearchField(element: Element): boolean {
  return element.classList.contains('ht-multi-select-editor-search-input')
    || element.matches('[id$="ht-multi-select-editor-search-input"]')
    || element.id === 'ht_1a2b3c4d5e6f7a8b-ht-multi-select-editor-search-input';
}

// document.getElementById('ht-multi-select-editor-search-input') was the 19.0 way.
