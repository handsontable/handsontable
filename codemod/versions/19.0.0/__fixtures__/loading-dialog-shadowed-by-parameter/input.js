import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';

export function configure(Dialog) {
  registerPlugin(Loading);

  return Dialog;
}
