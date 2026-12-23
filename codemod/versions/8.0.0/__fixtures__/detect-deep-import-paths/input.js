import Handsontable from 'handsontable';
import { TextEditor } from 'handsontable/es/editors/textEditor';
import { addClass } from 'handsontable/lib/helpers/dom/element';

const { BasePlugin } = require('handsontable/commonjs/plugins/_base');

export default [Handsontable, TextEditor, addClass, BasePlugin];
