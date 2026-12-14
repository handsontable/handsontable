import Handsontable from 'handsontable';
// TODO(handsontable-codemod 17.0.0/persistent-state-plugin): PersistentState: Remove the import and its registration, because 17.0 removed the...
import { PersistentState } from 'handsontable/plugins';
// TODO(handsontable-codemod 17.0.0/persistent-state-types): Settings: Remove the type, because 17.0 removed the PersistentState plugin.
// TODO(handsontable-codemod 17.0.0/persistent-state-types): ValueHolder: Remove the type, because 17.0 removed the PersistentState plugin.
import type { Settings, ValueHolder } from 'handsontable/plugins/persistentState';

registerPlugin(PersistentState);

const settings: Settings = true;
const holder: ValueHolder = { value: undefined };
// TODO(handsontable-codemod 17.0.0/ns-persistent-state): Remove the type, because 17.0 removed the PersistentState plugin.
const legacy: Handsontable.plugins.PersistentState.Settings = settings;

export { holder, legacy };
