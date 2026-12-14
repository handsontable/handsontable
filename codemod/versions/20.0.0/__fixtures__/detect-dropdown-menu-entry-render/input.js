import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  dropdownMenu: [
    'col_left',
    { key: 'note', name: 'Note', render(element) { element.textContent = 'x'; } },
    { key: 'plain', name: 'Plain', renderer() {} },
  ],
});
