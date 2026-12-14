import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';

if (window.first) registerPlugin(Loading); else {
  registerPlugin(Loading);
}

function late() {
  registerPlugin(Loading);
}
