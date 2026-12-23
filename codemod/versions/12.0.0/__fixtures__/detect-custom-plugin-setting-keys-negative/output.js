import { BasePlugin } from 'handsontable/plugins/base';

export class Marker extends BasePlugin {
  static get PLUGIN_KEY() {
    return 'marker';
  }

  static get SETTING_KEYS() {
    return true;
  }

  updatePlugin() {
    super.updatePlugin();
  }
}
