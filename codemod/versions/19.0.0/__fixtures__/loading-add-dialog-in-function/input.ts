import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';

export function setup(element: HTMLElement) {
  // Show a spinner while the data loads.
  registerPlugin(Loading);

  return new Handsontable(element, { loading: true });
}
