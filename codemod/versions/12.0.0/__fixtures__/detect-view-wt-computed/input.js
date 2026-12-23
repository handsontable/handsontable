import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.view['wt'].draw();
// hot.view['wt'] in a comment
hot.view['wtTable'].draw();
