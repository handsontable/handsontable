import Handsontable from 'handsontable';

// TODO(handsontable-codemod 20.0.0/page-size-select-field): Update this selector for the new markup of the pagination page size select. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-pagination-page-size-select-is-wrapped-in-a-field
const box = document.querySelector('.ht-page-size-section > .ht-page-size-section__select-wrapper');
// TODO(handsontable-codemod 20.0.0/page-size-select-field): Update this selector for the new markup of the pagination page size select. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-pagination-page-size-select-is-wrapped-in-a-field
const select = document.querySelector('.ht-page-size-section__select-wrapper select[aria-label]');
// TODO(handsontable-codemod 20.0.0/page-size-select-field): Update this selector for the new markup of the pagination page size select. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-pagination-page-size-select-is-wrapped-in-a-field
const named = container.querySelector('.ht-page-size-section select[name="pageSize"][aria-label="Page size"]');

// A descendant selector still matches the box.
const okBox = document.querySelector('.ht-page-size-section .ht-page-size-section__select-wrapper');
const okSelect = document.querySelector('.ht-page-size-section__select-wrapper select[name="pageSize"]');
const okButton = document.querySelector('.ht-page-size-section button[aria-label]');
const unrelated = document.querySelector('.my-pagination > .my-page-size');

new Handsontable(document.querySelector('#grid'), { pagination: true });
