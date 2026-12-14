import { command } from '../editor/closeWithoutSaving';
import type { HotInstance } from '../../../../core/types';

/**
 * Builds the slice of an instance the command reads, with a real focused element so the active element
 * the command inspects is a real one.
 */
function createHot({ focusMode, hasBrowserFocus, focused, hasRefocusElement = true }: {
  focusMode: 'cell' | 'mixed',
  hasBrowserFocus: boolean,
  focused: 'textarea' | 'td' | 'button' | 'div',
  hasRefocusElement?: boolean,
}) {
  const element = document.createElement(focused);

  if (focused === 'td' || focused === 'div') {
    element.tabIndex = -1;
  }

  document.body.appendChild(element);
  element.focus();

  const editor = { focus: jest.fn() };
  const focusManager = {
    getFocusMode: () => focusMode,
    hasBrowserFocus: () => hasBrowserFocus,
    focusOnHighlightedCell: jest.fn(),
    getRefocusElement: () => (hasRefocusElement ? element : undefined),
  };
  const editorManager = {
    activeEditor: editor,
    closeEditorAndRestoreOriginalValue: jest.fn(),
  };
  const hot = {
    rootDocument: document,
    _getEditorManager: () => editorManager,
    getFocusManager: () => focusManager,
    getShortcutManager: () => ({ isCtrlPressed: () => false }),
  } as unknown as HotInstance;

  return { hot, editor, focusManager, editorManager, element };
}

describe('editorCloseWithoutSaving', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('closes the editor and restores the original value', () => {
    const { hot, editorManager } = createHot({ focusMode: 'cell', hasBrowserFocus: true, focused: 'textarea' });

    command.callback(hot);

    expect(editorManager.closeEditorAndRestoreOriginalValue).toHaveBeenCalledWith(false);
  });

  it('moves the focus to the highlighted cell when it is still on the editor field (cell focus mode)', () => {
    const { hot, editor, focusManager } = createHot({ focusMode: 'cell', hasBrowserFocus: true, focused: 'textarea' });

    command.callback(hot);

    expect(focusManager.focusOnHighlightedCell).toHaveBeenCalledTimes(1);
    expect(editor.focus).not.toHaveBeenCalled();
  });

  it('leaves the focus alone when it is already on a cell', () => {
    const { hot, focusManager } = createHot({ focusMode: 'cell', hasBrowserFocus: true, focused: 'td' });

    command.callback(hot);

    expect(focusManager.focusOnHighlightedCell).not.toHaveBeenCalled();
  });

  it('leaves the focus alone when the browser focus is outside the grid', () => {
    const { hot, focusManager } = createHot({ focusMode: 'cell', hasBrowserFocus: false, focused: 'textarea' });

    command.callback(hot);

    expect(focusManager.focusOnHighlightedCell).not.toHaveBeenCalled();
  });

  it.each(['button', 'div'] as const)('moves the focus to the highlighted cell when a custom editor\'s %s holds it', (focused) => {
    const { hot, focusManager } = createHot({ focusMode: 'cell', hasBrowserFocus: true, focused });

    command.callback(hot);

    expect(focusManager.focusOnHighlightedCell).toHaveBeenCalledTimes(1);
  });

  it('decides from the focus the editor held before it closed', () => {
    const { hot, focusManager, editorManager, element } = createHot({
      focusMode: 'cell',
      hasBrowserFocus: true,
      focused: 'button',
    });

    editorManager.closeEditorAndRestoreOriginalValue.mockImplementation(() => element.blur());

    command.callback(hot);

    expect(focusManager.focusOnHighlightedCell).toHaveBeenCalledTimes(1);
  });

  it('moves the focus to the highlighted cell in the mixed focus mode when the editor has no field to refocus', () => {
    const { hot, editor, focusManager } = createHot({
      focusMode: 'mixed',
      hasBrowserFocus: true,
      focused: 'button',
      hasRefocusElement: false,
    });

    editor.focus.mockImplementation(() => {
      throw new Error('The editor is closed.');
    });

    expect(() => command.callback(hot)).not.toThrow();
    expect(editor.focus).not.toHaveBeenCalled();
    expect(focusManager.focusOnHighlightedCell).toHaveBeenCalledTimes(1);
  });

  it('keeps the focus on the editor field in the mixed focus mode (imeFastEdit)', () => {
    const { hot, editor, focusManager } = createHot({ focusMode: 'mixed', hasBrowserFocus: true, focused: 'textarea' });

    command.callback(hot);

    expect(editor.focus).toHaveBeenCalledTimes(1);
    expect(focusManager.focusOnHighlightedCell).not.toHaveBeenCalled();
  });
});
