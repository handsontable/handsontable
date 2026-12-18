import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { colHeaders: true });

// document.querySelector('#grid > .ht_master');
hot.rootElement.querySelector('.ht_master .htCore');
document.querySelector('#grid .ht_master');
