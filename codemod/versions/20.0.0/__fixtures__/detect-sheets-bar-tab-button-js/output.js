import Handsontable from 'handsontable';

// TODO(handsontable-codemod 20.0.0/sheets-bar-tab-button): Select the sheet tab by its class alone. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-sheet-tab-is-a-button-element
const tabs = document.querySelectorAll('div.ht-sheets-bar__tab[role="button"]');
// TODO(handsontable-codemod 20.0.0/sheets-bar-tab-button): Select the sheet tab by its class alone. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-sheet-tab-is-a-button-element
const buttons = bar.querySelectorAll('[role=button].ht-sheets-bar__tab');
// TODO(handsontable-codemod 20.0.0/sheets-bar-tab-button): Select the sheet tab by its class alone. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-sheet-tab-is-a-button-element
const divs = bar.querySelectorAll('.ht-sheets-bar__tabs > div.ht-sheets-bar__tab');

// TODO(handsontable-codemod 20.0.0/sheets-bar-tab-button): Select the sheet tab by its class alone. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-sheet-tab-is-a-button-element
const typed = bar.querySelector('div[role="button"].ht-sheets-bar__tab');

// A selector by the class alone still matches.
const all = document.querySelectorAll('.ht-sheets-bar__tab');
const active = document.querySelector('.ht-sheets-bar__tab--active');
const button = document.querySelector('button.ht-sheets-bar__tab');
const other = document.querySelector('div.my-tab[role="button"]');

new Handsontable(document.querySelector('#grid'), { sheetsBar: true });
