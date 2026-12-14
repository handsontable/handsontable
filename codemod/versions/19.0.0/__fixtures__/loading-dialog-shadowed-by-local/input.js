import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';

export async function setup() {
  const Dialog = (await import('./ui/Dialog.js')).default;

  Dialog.mount();
  registerPlugin(Loading);
}
