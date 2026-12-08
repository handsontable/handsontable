import Handsontable from 'handsontable';

const box = document.querySelector('.ht-page-size-section > .ht-page-size-section__select-wrapper');
const select = document.querySelector('.ht-page-size-section__select-wrapper select[aria-label]');
const named = container.querySelector('.ht-page-size-section select[name="pageSize"][aria-label="Page size"]');

// A descendant selector still matches the box.
const okBox = document.querySelector('.ht-page-size-section .ht-page-size-section__select-wrapper');
const okSelect = document.querySelector('.ht-page-size-section__select-wrapper select[name="pageSize"]');
const okButton = document.querySelector('.ht-page-size-section button[aria-label]');
const unrelated = document.querySelector('.my-pagination > .my-page-size');

new Handsontable(document.querySelector('#grid'), { pagination: true });
