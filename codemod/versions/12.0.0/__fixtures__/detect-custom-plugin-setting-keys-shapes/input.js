import { BasePlugin } from 'handsontable/plugins/base';

export class Marker extends BasePlugin {
  updatePlugin(settings) {
    super.updatePlugin(settings);
  }
}

export class Sum extends BasePlugin {
  updatePlugin = () => {
    this.enablePlugin();
  };
}
