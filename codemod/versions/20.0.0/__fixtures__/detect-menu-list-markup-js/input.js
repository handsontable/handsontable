import Handsontable from 'handsontable';

const items = document.querySelectorAll('.htContextMenu .htCore td');
const disabled = document.querySelectorAll('.htDropdownMenu tbody td.htDisabled');
const submenu = document.querySelector('.htContextMenuSub_Alignment td');

// The new markup, and a cell of the grid, still match.
const current = document.querySelector('.htContextMenu .ht-menu__list > li.current');
const cell = document.querySelector('.handsontable td.current');
