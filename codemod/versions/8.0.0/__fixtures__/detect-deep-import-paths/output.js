import Handsontable from 'handsontable';
// TODO(handsontable-codemod 8.0.0/deep-import-paths): Remove es, commonjs, or lib from this path, because the package has no such directories from 8.3 on.
import { TextEditor } from 'handsontable/es/editors/textEditor';
// TODO(handsontable-codemod 8.0.0/deep-import-paths): Remove es, commonjs, or lib from this path, because the package has no such directories from 8.3 on.
import { addClass } from 'handsontable/lib/helpers/dom/element';

// TODO(handsontable-codemod 8.0.0/deep-import-paths): Remove es, commonjs, or lib from this path, because the package has no such directories from 8.3 on.
const { BasePlugin } = require('handsontable/commonjs/plugins/_base');

export default [Handsontable, TextEditor, addClass, BasePlugin];
