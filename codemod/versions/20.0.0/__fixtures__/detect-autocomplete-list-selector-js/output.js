import Handsontable from 'handsontable';

// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const options = document.querySelectorAll('.autocompleteEditor tbody td');
// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const current = document.querySelector(".handsontable.autocompleteEditor td.current");
// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const list = document.querySelector(`div.autocompleteEditor`);
// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const box = container.querySelector('.listbox.handsontable');
// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const table = hot.rootElement.querySelector('.handsontable.listbox .htCore');

// The new markup still matches.
const items = document.querySelectorAll('.ht-editor__list[data-ht-open] .ht-listbox__option');

new Handsontable(document.querySelector('#grid'), { columns: [{ type: 'autocomplete', source: ['EUR', 'USD'] }] });
