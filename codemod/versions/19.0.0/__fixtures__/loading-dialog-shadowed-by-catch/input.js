import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';

try {
  run();
} catch (Dialog) {
  registerPlugin(Loading);
}
