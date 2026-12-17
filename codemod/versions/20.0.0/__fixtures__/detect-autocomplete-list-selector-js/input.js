import Handsontable from 'handsontable';

const options = document.querySelectorAll('.autocompleteEditor tbody td');
const current = document.querySelector(".handsontable.autocompleteEditor td.current");
const list = document.querySelector(`div.autocompleteEditor`);
const box = container.querySelector('.listbox.handsontable');
const table = hot.rootElement.querySelector('.handsontable.listbox .htCore');

// The new markup still matches.
const items = document.querySelectorAll('.ht-editor__list[data-ht-open] .ht-listbox__option');

new Handsontable(document.querySelector('#grid'), { columns: [{ type: 'autocomplete', source: ['EUR', 'USD'] }] });
