import Handsontable from 'handsontable';
import { UndoRedo, registerPlugin } from 'handsontable/plugins';
import type { Settings } from 'handsontable/plugins/manualColumnResize';

registerPlugin(UndoRedo);

const widths: Settings = true;
const kept: Handsontable.plugins.ManualColumnResize.Settings = widths;

export { kept };
