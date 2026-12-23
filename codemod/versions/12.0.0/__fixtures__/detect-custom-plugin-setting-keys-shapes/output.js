import { BasePlugin } from 'handsontable/plugins/base';

export class Marker extends BasePlugin {
  // TODO(handsontable-codemod 12.0.0/custom-plugin-setting-keys): Check which options this plugin reads, and list them in a static SETTING_KEYS getter. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#adjust-to-the-updateplugin-changes
  updatePlugin(settings) {
    super.updatePlugin(settings);
  }
}

export class Sum extends BasePlugin {
  // TODO(handsontable-codemod 12.0.0/custom-plugin-setting-keys): Check which options this plugin reads, and list them in a static SETTING_KEYS getter. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#adjust-to-the-updateplugin-changes
  updatePlugin = () => {
    this.enablePlugin();
  };
}
