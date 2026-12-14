import Handsontable from 'handsontable/base';
import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';

function boot() {
  registerPlugin(Dialog);

  if (window.ready) {
    registerPlugin(Loading);
  }
}
