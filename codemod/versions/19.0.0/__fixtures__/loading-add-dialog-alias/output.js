import Handsontable from 'handsontable/base';
import { registerPlugin, Loading as LoadingPlugin, Dialog } from 'handsontable/plugins';

registerPlugin(Dialog);
registerPlugin(LoadingPlugin);
new Handsontable(document.body, { loading: true });
