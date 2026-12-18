import { HotTable } from '@handsontable/react';
import { registerAllModules } from 'handsontable/registry';

const { HotColumn } = require('@handsontable/react');

registerAllModules();

export const Grid = () => <HotTable><HotColumn data="id" /></HotTable>;
