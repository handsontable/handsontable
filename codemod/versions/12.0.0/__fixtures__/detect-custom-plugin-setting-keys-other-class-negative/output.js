import Handsontable from 'handsontable';

export class Registry extends Store {
  updatePlugin() {
    return Handsontable.version;
  }
}
