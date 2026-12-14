import Handsontable from 'handsontable/base';
import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';

registerPlugin(Dialog);
registerPlugin(Loading);

if (window.skipDialog) {
  throw new Error('No dialog');
}

registerPlugin(Dialog);
