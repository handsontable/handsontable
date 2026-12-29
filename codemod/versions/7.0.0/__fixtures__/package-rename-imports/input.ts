import Handsontable from 'handsontable-pro';
import * as Pro from "handsontable-pro";
import 'handsontable-pro/dist/handsontable.full.css';
import { HotTable } from '@handsontable-pro/react';
import type { GridSettings } from 'handsontable-pro';
import Legacy = require('handsontable-pro');

export { default } from 'handsontable-pro';
export * from '@handsontable-pro/angular';

const plain = require('handsontable-pro/languages/pl-PL');
const lazy = () => import('handsontable-pro');
const templated = () => import(`handsontable-pro`);
type Settings = import('handsontable-pro').GridSettings;
