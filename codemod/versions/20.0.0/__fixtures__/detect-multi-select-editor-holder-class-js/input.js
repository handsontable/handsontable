import Handsontable from 'handsontable';

const editor = document.querySelector('.handsontableEditor.ht-multi-select-editor');
const search = document.querySelector(".handsontableEditor .ht-multi-select-editor-search-input");
const holder = container.querySelector(`.ht-multi-select-editor.handsontableEditor`);

// The new markup, and the class on its own, still match.
const own = document.querySelector('.ht-multi-select-editor');
const wrapper = document.querySelector('.ht-multi-select-editor__holder');
const nested = document.querySelector('.handsontableEditor');

new Handsontable(document.querySelector('#grid'), { columns: [{ type: 'multiselect', source: ['EUR', 'USD'] }] });
