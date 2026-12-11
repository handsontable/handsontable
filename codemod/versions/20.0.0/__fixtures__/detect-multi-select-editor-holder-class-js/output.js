import Handsontable from 'handsontable';

// TODO(handsontable-codemod 20.0.0/multi-select-editor-holder-class): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const editor = document.querySelector('.handsontableEditor.ht-multi-select-editor');
// TODO(handsontable-codemod 20.0.0/multi-select-editor-holder-class): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const search = document.querySelector(".handsontableEditor .ht-multi-select-editor-search-input");
// TODO(handsontable-codemod 20.0.0/multi-select-editor-holder-class): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const holder = container.querySelector(`.ht-multi-select-editor.handsontableEditor`);

// The new markup, and the class on its own, still match.
const own = document.querySelector('.ht-multi-select-editor');
const wrapper = document.querySelector('.ht-multi-select-editor__holder');
const nested = document.querySelector('.handsontableEditor');

new Handsontable(document.querySelector('#grid'), { columns: [{ type: 'multiselect', source: ['EUR', 'USD'] }] });
