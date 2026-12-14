import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';
import { Dialog } from 'my-ui';

// TODO(handsontable-codemod 19.0.0/loading-without-dialog): Add the Dialog plugin next to Loading. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-loading-plugin-needs-the-dialog-plugin-registered
registerPlugin(Loading);
// TODO(handsontable-codemod 19.0.0/loading-without-dialog): Add the Dialog plugin next to Loading. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-loading-plugin-needs-the-dialog-plugin-registered
registerPlugin(Loading);

function setup(visible) {
  if (visible) {
    // TODO(handsontable-codemod 19.0.0/loading-without-dialog): Add the Dialog plugin next to Loading. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-loading-plugin-needs-the-dialog-plugin-registered
    registerPlugin(Loading);
  }
}
