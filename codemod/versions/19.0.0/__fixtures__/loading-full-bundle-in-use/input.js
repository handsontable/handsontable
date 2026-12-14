import Handsontable from 'handsontable';
import { registerPlugin, Loading } from 'handsontable/plugins';

registerPlugin(Loading);

new Handsontable(document.body, { loading: true });
