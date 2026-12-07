import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';
import { Dialog } from 'my-ui';

registerPlugin(Loading);
registerPlugin(Loading);

function setup(visible) {
  if (visible) {
    registerPlugin(Loading);
  }
}
