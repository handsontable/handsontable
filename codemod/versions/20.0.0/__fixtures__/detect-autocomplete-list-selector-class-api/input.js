import Handsontable from 'handsontable';

const isOpenList = (element) => element.classList.contains('autocompleteEditor');
const isOpenDropdown = (element) => element.classList.contains("autocompleteEditor");
const isOpenTemplate = (element) => element.classList.contains(`autocompleteEditor`);
const lists = document.getElementsByClassName('handsontable autocompleteEditor');
const dropdowns = hot.rootElement.ownerDocument.getElementsByClassName("autocompleteEditor listbox");

// The new markup, and a class that only contains the name.
const items = document.getElementsByClassName('ht-listbox__option');

new Handsontable(document.querySelector('#grid'), { columns: [{ type: 'autocomplete', source: ['EUR', 'USD'] }] });
