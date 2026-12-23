import { BasePlugin } from 'handsontable/plugins/base';

export class Marker extends BasePlugin {
  static get PLUGIN_KEY() {
    return 'marker';
  }

  updatePlugin() {
    this.disablePlugin();
    this.enablePlugin();
    super.updatePlugin();
  }
}
