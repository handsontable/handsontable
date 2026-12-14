import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';

export const Grid = ({ Dialog }) => {
  registerPlugin(Loading);

  return <Dialog />;
};
