import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';
import { registerPlugin, Loading } from 'handsontable/plugins';

registerAllModules();
registerPlugin(Loading);
