import Handsontable from 'handsontable/base';
import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';

function setup(a, b) {
  if (a) {
    registerPlugin(Dialog);
    registerPlugin(Loading);
  }

  if (b) return;

  registerPlugin(Dialog);
}
