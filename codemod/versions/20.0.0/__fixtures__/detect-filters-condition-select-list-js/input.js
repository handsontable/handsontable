import Handsontable from 'handsontable';

const caption = document.querySelector('.htFiltersMenuCondition .htUISelectCaption').textContent;
const options = document.querySelectorAll('.htFiltersConditionsMenu tbody td');
const arrow = menu.querySelector(".htUISelectDropdown");

// The wrapper, the list's own class, and the new markup still match.
const select = document.querySelector('.htFiltersMenuCondition .htUISelect');
const list = document.querySelector('.htFiltersConditionsMenu');
const value = document.querySelector('.htUISelect .ht-select__value');
const items = document.querySelectorAll('.htFiltersConditionsMenu .ht-listbox__option');

new Handsontable(document.querySelector('#grid'), { filters: true, dropdownMenu: true });
