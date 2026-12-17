// TODO(handsontable-codemod 15.0.0/legacy-wrapper-imports): Replace this import with @handsontable/react-wrapper. See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#introducing-the-new-react-wrapper
import { HotTable } from '@handsontable/react';
import { registerAllModules } from 'handsontable/registry';

// TODO(handsontable-codemod 15.0.0/legacy-wrapper-imports): Replace this import with @handsontable/react-wrapper. See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#introducing-the-new-react-wrapper
const { HotColumn } = require('@handsontable/react');

registerAllModules();

export const Grid = () => <HotTable><HotColumn data="id" /></HotTable>;
