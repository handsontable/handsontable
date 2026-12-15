import Handsontable from 'handsontable';

// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const isOpenList = (element) => element.classList.contains('autocompleteEditor');
// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const isOpenDropdown = (element) => element.classList.contains("autocompleteEditor");
// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const isOpenTemplate = (element) => element.classList.contains(`autocompleteEditor`);
// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const lists = document.getElementsByClassName('handsontable autocompleteEditor');
// TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const dropdowns = hot.rootElement.ownerDocument.getElementsByClassName("autocompleteEditor listbox");

// The new markup, and a class that only contains the name.
const items = document.getElementsByClassName('ht-listbox__option');

new Handsontable(document.querySelector('#grid'), { columns: [{ type: 'autocomplete', source: ['EUR', 'USD'] }] });
