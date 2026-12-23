import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

// TODO(handsontable-codemod 12.0.0/view-wt): Rename view.wt to view._wt, or stop using it. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#avoid-referring-to-_wt
hot.view['wt'].draw();
// hot.view['wt'] in a comment
hot.view['wtTable'].draw();
