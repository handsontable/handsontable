import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  contextMenu: [
    { key: 'note', name: 'Note', render() {}, callback() {} },
  ],
});
