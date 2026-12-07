import Handsontable from 'handsontable/base';
import { registerPlugin, Loading, Dialog, Filters } from 'handsontable/plugins';

function setup() {
  registerPlugin(Loading);
  registerPlugin(Filters);
  registerPlugin(Dialog);
}
