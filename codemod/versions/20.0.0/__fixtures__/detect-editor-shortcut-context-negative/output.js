import Handsontable from 'handsontable';

// A custom editor that extends BaseEditor is described here, not written.
class Upper extends Handsontable.editors.TextEditor {}

class Lower extends Handsontable.editors.BaseEditorMixin {}

new Handsontable(document.querySelector('#grid'), { data: [[1]], editor: Upper });
