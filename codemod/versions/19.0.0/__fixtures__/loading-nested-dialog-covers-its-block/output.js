import Handsontable from 'handsontable/base';
import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';

function setup() {
  registerPlugin(Dialog);
  registerPlugin(Loading);
}

function other() {
  registerPlugin(Dialog);
  registerPlugin(Loading);
}
