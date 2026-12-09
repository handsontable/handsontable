import Handsontable from 'handsontable';
import { PersistentState } from 'handsontable/plugins';
import type { Settings, ValueHolder } from 'handsontable/plugins/persistentState';

registerPlugin(PersistentState);

const settings: Settings = true;
const holder: ValueHolder = { value: undefined };
const legacy: Handsontable.plugins.PersistentState.Settings = settings;

export { holder, legacy };
