import { HotTable } from '@handsontable/react-wrapper';
import Handsontable from 'handsontable/base';
import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';

registerPlugin(Dialog);
registerPlugin(Loading);

export const App = () => <HotTable data={[]} loading />;
