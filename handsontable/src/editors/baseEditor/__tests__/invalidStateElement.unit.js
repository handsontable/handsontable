import Core from 'handsontable/core';
import { registerCellType } from 'handsontable/cellTypes/registry';
import { TextCellType } from 'handsontable/cellTypes/textType';
import { registerRenderer, baseRenderer, textRenderer } from 'handsontable/renderers';
import { BaseEditor } from 'handsontable/editors/baseEditor';
import { TextEditor } from 'handsontable/editors/textEditor';
import { SelectEditor } from 'handsontable/editors/selectEditor';
import { MultiSelectEditor } from 'handsontable/editors/multiSelectEditor';
import { announce } from '../../../utils/a11yAnnouncer';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

jest.mock('../../../utils/a11yAnnouncer', () => ({
  ...jest.requireActual('../../../utils/a11yAnnouncer'),
  announce: jest.fn(),
}));

registerCellType(TextCellType);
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
 * Lets the validator microtasks, and what their answers queue, run.
 */
async function flush() {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}

/**
 * Accepts values shorter than three characters.
 *
 * @param {*} value The validated value.
 * @param {Function} callback The validator callback.
 */
function shortValue(value, callback) {
  callback(String(value ?? '').length < 3);
}

describe('BaseEditor#getInvalidStateElement', () => {
  let container;
  let core;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    core = null;
    announce.mockClear();
  });

  afterEach(() => {
    if (core && !core.isDestroyed) {
      core.destroy();
    }

    container.remove();
  });

  it('names no element by default, and the field in the text and select editors', () => {
    core = createHot(container, { data: [['ab']] });

    const textEditor = new TextEditor(core);
    const selectEditor = new SelectEditor(core);

    expect(new BaseEditor(core).getInvalidStateElement()).toBeNull();
    expect(textEditor.getInvalidStateElement()).toBe(textEditor.TEXTAREA);
    expect(selectEditor.getInvalidStateElement()).toBe(selectEditor.select);
  });

  it('names no element in the multiselect editor before it prepares a cell', () => {
    core = createHot(container, { data: [['ab']] });

    expect(new MultiSelectEditor(core).getInvalidStateElement()).toBeNull();
  });

  /**
   * Opens the editor of cell (0, 0), types the value and confirms it.
   *
   * @param {string} value The typed value.
   * @returns {Promise<TextEditor>} The active editor.
   */
  async function confirmValue(value) {
    if (!core.getActiveEditor()?.isOpened()) {
      core.selectCell(0, 0);
      core.getActiveEditor().beginEditing();
    }

    const editor = core.getActiveEditor();

    editor.setValue(value);
    editor.finishEditing();
    await flush();

    return editor;
  }

  it('marks the named field while a rejection stands, and clears it on an accepted confirm', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    core.selectCell(0, 0);

    const editor = core.getActiveEditor();

    editor.beginEditing();
    editor.setValue('abc');
    editor.finishEditing();
    await flush();

    expect(editor.isOpened()).toBe(true);
    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('true');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Invalid value. Correct it, or press Escape to cancel.', 'assertive');

    editor.setValue('x');
    editor.finishEditing();
    await flush();

    expect(editor.isOpened()).toBe(false);
    expect(core.getDataAtCell(0, 0)).toBe('x');
    expect(editor.TEXTAREA.hasAttribute('aria-invalid')).toBe(false);
  });

  it('marks the field before it takes the focus back', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    core.selectCell(0, 0);

    const editor = core.getActiveEditor();
    const markOnFocus = [];
    const focus = editor.focus.bind(editor);

    editor.focus = () => {
      markOnFocus.push(editor.TEXTAREA.getAttribute('aria-invalid'));
      focus();
    };
    editor.beginEditing();
    markOnFocus.length = 0;
    editor.setValue('abc');
    editor.TEXTAREA.blur();
    editor.finishEditing();
    await flush();

    expect(markOnFocus).toEqual(['true']);
  });

  it('leaves the field and its caret alone when the field keeps the focus', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    core.selectCell(0, 0);

    const editor = core.getActiveEditor();

    editor.beginEditing();
    editor.setValue('abcd');
    editor.TEXTAREA.focus();
    editor.TEXTAREA.setSelectionRange(1, 1);

    const focus = jest.spyOn(editor, 'focus');
    const labelWrites = [];
    const observer = new MutationObserver(records => labelWrites.push(...records));

    observer.observe(editor.TEXTAREA, { attributes: true, attributeFilter: ['aria-label'] });
    editor.finishEditing();
    await flush();
    labelWrites.push(...observer.takeRecords());
    observer.disconnect();

    expect(editor.isOpened()).toBe(true);
    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('true');
    expect(focus).not.toHaveBeenCalled();
    expect(editor.TEXTAREA.selectionStart).toBe(1);
    expect(labelWrites.length).toBe(0);
  });

  it('clears the mark when the edited cell scrolls out of the rendered rows', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    const editor = await confirmValue('abc');

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('true');

    editor.getEditedCell = () => null;
    editor.refreshDimensions();

    expect(editor.TEXTAREA.hasAttribute('aria-invalid')).toBe(false);
  });

  it('writes nothing with ariaTags off, while the rejection still keeps the editor open', async() => {
    core = createHot(container, {
      data: [['ab']],
      ariaTags: false,
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    core.selectCell(0, 0);

    const editor = core.getActiveEditor();

    editor.beginEditing();
    editor.setValue('abc');
    editor.finishEditing();
    await flush();

    expect(editor.isOpened()).toBe(true);
    expect(editor.TEXTAREA.hasAttribute('aria-invalid')).toBe(false);
    expect(announce).not.toHaveBeenCalled();
  });

  it('clears the mark when the edit is cancelled', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    const editor = await confirmValue('abc');

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('true');

    editor.cancelChanges();

    expect(editor.isOpened()).toBe(false);
    expect(editor.TEXTAREA.hasAttribute('aria-invalid')).toBe(false);
    expect(core.getDataAtCell(0, 0)).toBe('ab');
  });

  it('clears the mark of an editor closed by another path before it edits the next cell', async() => {
    core = createHot(container, {
      data: [['ab'], ['cd']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    const editor = await confirmValue('abc');

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('true');

    // What happens when the edited cell scrolls out of the rendered rows.
    editor.hideForScroll();
    editor.prepare(1, 0, 0, core.getCell(1, 0), 'cd', core.getCellMeta(1, 0));

    expect(editor.TEXTAREA.hasAttribute('aria-invalid')).toBe(false);
  });

  it('replaces an aria-invalid of "false" for the time of the rejection and puts it back', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    core.selectCell(0, 0);
    core.getActiveEditor().TEXTAREA.setAttribute('aria-invalid', 'false');

    const editor = await confirmValue('abc');

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('true');

    await confirmValue('x');

    expect(editor.isOpened()).toBe(false);
    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('false');
  });

  it('replaces an empty aria-invalid for the time of the rejection and puts it back', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    core.selectCell(0, 0);
    core.getActiveEditor().TEXTAREA.setAttribute('aria-invalid', '');

    const editor = await confirmValue('abc');

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('true');

    editor.cancelChanges();

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('');
  });

  it('leaves any other aria-invalid the application set, and still announces', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    core.selectCell(0, 0);
    core.getActiveEditor().TEXTAREA.setAttribute('aria-invalid', 'grammar');

    const editor = await confirmValue('abc');

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('grammar');
    expect(announce).toHaveBeenCalledTimes(1);

    editor.cancelChanges();

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('grammar');
  });

  it('prepares an editor built without its constructor, as a test double is', () => {
    core = createHot(container, { data: [['ab']] });

    const editor = Object.create(TextEditor.prototype);

    editor.hot = core;
    editor._opened = false;

    expect(() => BaseEditor.prototype.prepare.call(editor, 0, 0, 0, null, 'ab', core.getCellMeta(0, 0)))
      .not.toThrow();
  });

  it('keeps a value written over the mark when the rejection ends', async() => {
    core = createHot(container, {
      data: [['ab']],
      columns: [{ validator: shortValue, allowInvalid: false }],
    });

    const editor = await confirmValue('abc');

    editor.TEXTAREA.setAttribute('aria-invalid', 'spelling');
    editor.cancelChanges();

    expect(editor.TEXTAREA.getAttribute('aria-invalid')).toBe('spelling');
  });
});

describe('SelectEditor#prepare while open', () => {
  let container;
  let core;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    core.destroy();
    container.remove();
  });

  it('keeps the picked option, and shows the stored value when the rebuilt list no longer has it', () => {
    let options = ['Open', 'Closed', 'Archived'];

    core = createHot(container, {
      data: [['Closed']],
      columns: [{ editor: SelectEditor, selectOptions: () => options }],
    });
    core.selectCell(0, 0);

    const editor = core.getActiveEditor();

    editor.beginEditing();
    editor.setValue('Archived');
    editor.prepare(0, 0, 0, core.getCell(0, 0), 'Closed', core.getCellMeta(0, 0));

    expect(editor.getValue()).toBe('Archived');

    options = ['Open', 'Closed'];
    editor.prepare(0, 0, 0, core.getCell(0, 0), 'Closed', core.getCellMeta(0, 0));

    expect(editor.getValue()).toBe('Closed');
  });
});
