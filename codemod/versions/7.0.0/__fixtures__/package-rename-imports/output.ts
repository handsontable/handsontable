import Handsontable from 'handsontable';
import * as Pro from "handsontable";
import 'handsontable/dist/handsontable.full.css';
import { HotTable } from '@handsontable/react';
import type { GridSettings } from 'handsontable';
import Legacy = require('handsontable');

export { default } from 'handsontable';
export * from '@handsontable/angular';

const plain = require('handsontable/languages/pl-PL');
const lazy = () => import('handsontable');
const templated = () => import(`handsontable`);
type Settings = import('handsontable').GridSettings;
