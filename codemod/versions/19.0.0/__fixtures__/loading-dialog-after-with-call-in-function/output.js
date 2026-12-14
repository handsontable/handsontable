import Handsontable from 'handsontable/base';
import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';

function setup() {
  registerPlugin(Dialog);
  registerPlugin(Loading);
  make();
  registerPlugin(Dialog);
}
