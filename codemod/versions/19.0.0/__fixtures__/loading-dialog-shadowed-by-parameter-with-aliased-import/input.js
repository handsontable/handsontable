import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';
import { Dialog as HotDialog } from 'handsontable/plugins/dialog';

export function configure(Dialog) {
  registerPlugin(Loading);

  return [Dialog, HotDialog];
}
