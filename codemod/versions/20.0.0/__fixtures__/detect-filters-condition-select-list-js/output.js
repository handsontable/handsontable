import Handsontable from 'handsontable';

// TODO(handsontable-codemod 20.0.0/filters-condition-select-list): Select the Filter by condition select and its list by the new markup. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-by-condition-select-is-a-combobox-with-a-list
const caption = document.querySelector('.htFiltersMenuCondition .htUISelectCaption').textContent;
// TODO(handsontable-codemod 20.0.0/filters-condition-select-list): Select the Filter by condition select and its list by the new markup. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-by-condition-select-is-a-combobox-with-a-list
const options = document.querySelectorAll('.htFiltersConditionsMenu tbody td');
// TODO(handsontable-codemod 20.0.0/filters-condition-select-list): Select the Filter by condition select and its list by the new markup. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-by-condition-select-is-a-combobox-with-a-list
const arrow = menu.querySelector(".htUISelectDropdown");

// The wrapper, the list's own class, and the new markup still match.
const select = document.querySelector('.htFiltersMenuCondition .htUISelect');
const list = document.querySelector('.htFiltersConditionsMenu');
const value = document.querySelector('.htUISelect .ht-select__value');
const items = document.querySelectorAll('.htFiltersConditionsMenu .ht-listbox__option');

new Handsontable(document.querySelector('#grid'), { filters: true, dropdownMenu: true });
