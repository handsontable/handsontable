import Core from 'handsontable/core';
import { registerCellType } from 'handsontable/cellTypes/registry';
import { TextCellType } from 'handsontable/cellTypes/textType';
import { CheckboxCellType } from 'handsontable/cellTypes/checkboxType';
import { registerRenderer, baseRenderer, textRenderer } from 'handsontable/renderers';
import { BaseEditor } from 'handsontable/editors/baseEditor';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(TextCellType);
registerCellType(CheckboxCellType);
registerRenderer(baseRenderer);
registerRenderer(textRenderer);

/**
 * @param {HTMLElement} container Host element.
 * @param {object} settings Handsontable settings.
 * @returns {Core} An initialized Core instance.
 */
function createHot(container, settings) {
  const core = new Core(container, {
    theme: 'ht-theme-main',
    licenseKey: TEST_LICENSE_KEY,
    ...settings,
  });

  core.init();

  return core;
}

/**
 * A custom editor built on `BaseEditor` the way the cell editor guide builds one: its `open()` shows an
 * input and does not touch the shortcut manager.
 */
class InputEditor extends BaseEditor {
  init() {
    this.input = this.hot.rootDocument.createElement('input');
    this.hot.rootElement.appendChild(this.input);
  }

  getValue() {
    return this.input.value;
  }

  setValue(value) {
    this.input.value = value ?? '';
  }

  open() {
    this.input.style.display = '';
  }

  close() {
    this.input.style.display = 'none';
  }

  focus() {
    this.input.focus();
  }
}

describe('BaseEditor shortcuts context', () => {
  let container;
  let core;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    core = null;
  });

  afterEach(() => {
    if (core && !core.isDestroyed) {
      core.destroy();
    }

    container.remove();
  });

  it('activates the editor context while a custom editor is open, and the grid context once it closes', () => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ editor: InputEditor }],
    });

    const shortcutManager = core.getShortcutManager();

    core.selectCell(0, 0);

    expect(shortcutManager.getActiveContextName()).toBe('grid');

    const editor = core.getActiveEditor();

    editor.beginEditing();

    expect(editor.isOpened()).toBe(true);
    expect(shortcutManager.getActiveContextName()).toBe('editor');

    editor.setValue('cd');
    editor.finishEditing();

    expect(editor.isOpened()).toBe(false);
    expect(core.getDataAtCell(0, 0)).toBe('cd');
    expect(shortcutManager.getActiveContextName()).toBe('grid');
  });

  it('returns to the grid context when a custom editor is cancelled', () => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ editor: InputEditor }],
    });

    const shortcutManager = core.getShortcutManager();

    core.selectCell(0, 0);

    const editor = core.getActiveEditor();

    editor.beginEditing();

    expect(shortcutManager.getActiveContextName()).toBe('editor');

    editor.setValue('cd');
    editor.cancelChanges();

    expect(editor.isOpened()).toBe(false);
    expect(core.getDataAtCell(0, 0)).toBe('ab');
    expect(shortcutManager.getActiveContextName()).toBe('grid');
  });

  it('keeps the context a custom editor activates in its own `open()`', () => {
    class OwnContextEditor extends InputEditor {
      open() {
        super.open();
        this.hot.getShortcutManager().setActiveContextName('ownEditor');
      }
    }

    core = createHot(container, {
      data: [['ab']],
      columns: [{ editor: OwnContextEditor }],
    });

    const shortcutManager = core.getShortcutManager();

    shortcutManager.addContext('ownEditor');
    core.selectCell(0, 0);
    core.getActiveEditor().beginEditing();

    expect(shortcutManager.getActiveContextName()).toBe('ownEditor');
  });

  it('leaves the grid context in place for the checkbox editor', () => {
    core = createHot(container, {
      data: [[true]],
      columns: [{ type: 'checkbox' }],
    });

    core.selectCell(0, 0);
    core.getActiveEditor().beginEditing();

    expect(core.getShortcutManager().getActiveContextName()).toBe('grid');
  });
});
