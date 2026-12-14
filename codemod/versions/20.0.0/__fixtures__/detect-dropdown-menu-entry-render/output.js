import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  dropdownMenu: [
    'col_left',
    // TODO(handsontable-codemod 20.0.0/dropdown-menu-entry-render): Check this render function on a menu item, in a file that builds a column menu. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-dropdownmenu-entry-with-a-render-function-is-a-section
    { key: 'note', name: 'Note', render(element) { element.textContent = 'x'; } },
    { key: 'plain', name: 'Plain', renderer() {} },
  ],
});
