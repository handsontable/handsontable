import type { HotInstance } from '../../../../core/types';
import { getDeepActiveElement, isHTMLElement } from '../../../../helpers/dom/element';

export const command = {
  name: 'editorCloseWithoutSaving',
  callback(hot: HotInstance) {
    const editorManager = hot._getEditorManager();
    const focusManager = hot.getFocusManager();
    // Read before the editor closes: a focused element that `close()` hides keeps the focus until the next
    // rendering update, so a read after it tells nothing about where the focus was.
    const activeElement = getDeepActiveElement(hot.rootDocument);
    const hasBrowserFocus = focusManager.hasBrowserFocus();

    editorManager.closeEditorAndRestoreOriginalValue(hot.getShortcutManager().isCtrlPressed());

    // In the `mixed` focus mode (`imeFastEdit`) the hidden editor field holds the focus on purpose. An editor
    // with no such field (a custom editor, the select editors) gets the cell instead: its `focus()` may expect
    // an open editor.
    if (focusManager.getFocusMode() === 'mixed' && focusManager.getRefocusElement()) {
      editorManager.activeEditor?.focus();

      return;
    }

    // Closing without saving changes no selection, and the grid moves the browser focus to a cell only after
    // a selection change. The focus would stay on the closed editor's element (a field, a button, a list),
    // and a screen reader, which reads what takes the focus, would say nothing.
    if (hasBrowserFocus && isHTMLElement(activeElement) && activeElement.nodeName !== 'TD' &&
        activeElement.nodeName !== 'TH') {
      focusManager.focusOnHighlightedCell();
    }
  },
};
