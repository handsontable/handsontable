import { HotTable } from '@handsontable/react-wrapper';
import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';

registerPlugin(Loading);

export const App = () => <HotTable data={[]} loading />;
