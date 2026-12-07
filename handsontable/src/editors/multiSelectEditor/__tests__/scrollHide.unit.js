import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('MultiSelectEditor: a list hidden for a scroll', () => {
  let container;
  let hot;
  let focusedBeforeHide;
  const scrolledListTop = 7;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    hot = new Handsontable(container, {
      data: [[[], 'b'], [[], 'd']],
      columns: [
        { type: 'multiselect', source: ['Red', 'Green', 'Blue'] },
        {},
      ],
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Opens the editor of a cell, picks an option, and hides the list the way a scroll that takes the cell
   * out of the rendered range does (the edited cell has no rectangle).
   *
   * @param {number} row The visual row of the multi-select cell.
   * @returns {object} The editor.
   */
  function openPickAndHide(row) {
    hot.selectCell(row, 0);

    const editor = hot.getActiveEditor();

    editor.beginEditing();

    const checkbox = editor.dropdownContainerElement.querySelector('input[type="checkbox"]');

    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    checkbox.focus();
    focusedBeforeHide = checkbox;
    editor.dropdownContainerElement.scrollTop = scrolledListTop;

    const rect = jest.spyOn(editor, 'getEditedCellRect').mockReturnValue(null);

    editor.refreshDimensions();
    rect.mockRestore();

    return editor;
  }

  /**
   * Counts the shortcuts the editor context holds for a key.
   *
   * @param {string} key The key.
   * @returns {number}
   */
  function countEditorShortcuts(key) {
    return hot.getShortcutManager().getContext('editor').getShortcuts([key]).length;
  }

  it('keeps the edit alive while hidden', () => {
    const editor = openPickAndHide(0);

    expect(editor.isOpened()).toBe(false);
    expect(editor.state).toBe('STATE_EDITING');
    expect(editor.getValue()).toEqual(['Red']);
  });

  it('ends the hidden edit with a full teardown when the grid prepares the editor again', () => {
    const arrowDownShortcuts = countEditorShortcuts('arrowdown');
    const editor = openPickAndHide(0);

    // A render brought the cell back without a scroll, and a data write treats the hidden editor as closed.
    hot.setDataAtCell(1, 1, 'fed');

    expect(editor.state).toBe('STATE_VIRGIN');
    expect(countEditorShortcuts('arrowdown')).toBe(arrowDownShortcuts);

    hot.runHooks('afterScroll');

    expect(editor.isOpened()).toBe(false);
    expect(editor.dropdownContainerElement.parentElement.style.display).toBe('none');
  });

  it('comes back open, with its scroll position and focus, when the grid scrolls its cell back', () => {
    const editor = openPickAndHide(0);
    const list = editor.dropdownContainerElement;

    // The list had the focus and a scroll offset as it hid; the hide drops the focus to the body.
    document.activeElement?.blur();
    list.scrollTop = 0;

    hot.runHooks('afterScroll');

    expect(editor.isOpened()).toBe(true);
    expect(editor.state).toBe('STATE_EDITING');
    expect(list.parentElement.style.display).not.toBe('none');
    expect(list.scrollTop).toBe(scrolledListTop);
    expect(document.activeElement).toBe(focusedBeforeHide);
  });

  it('gives the shortcuts back to the grid when the grid prepares the editor again', () => {
    openPickAndHide(0);

    hot.setDataAtCell(1, 1, 'fed');

    expect(hot.getShortcutManager().getActiveContextName()).toBe('grid');
  });

  it('leaves the keyboard with another surface that took it while the list was hidden', () => {
    const shortcutManager = hot.getShortcutManager();

    openPickAndHide(0);
    shortcutManager.addContext('otherSurface');
    shortcutManager.setActiveContextName('otherSurface');

    hot.setDataAtCell(1, 1, 'fed');

    expect(shortcutManager.getActiveContextName()).toBe('otherSurface');
  });

  it('carries no picks of the ended edit into the next cell', () => {
    openPickAndHide(0);
    hot.setDataAtCell(1, 1, 'fed');

    hot.selectCell(1, 0);

    expect(hot.getActiveEditor().getValue()).toEqual([]);
  });
});

describe('MultiSelectEditor: a validator answer while the list is hidden for a scroll', () => {
  let container;
  let hot;
  let answers;
  let onValidatorCalled;

  beforeEach(() => {
    answers = [];
    onValidatorCalled = null;
    container = document.createElement('div');
    document.body.append(container);
    hot = new Handsontable(container, {
      data: [[[], 'b'], [[], 'd']],
      columns: [
        {
          type: 'multiselect',
          source: ['Red', 'Green', 'Blue'],
          allowInvalid: false,
          // Holds every answer until the test gives it.
          validator(value, callback) {
            answers.push(callback);
            onValidatorCalled?.();
          },
        },
        {},
      ],
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Opens the editor of the first cell and picks its first option, which saves and waits for the validator.
   *
   * @returns {object} The editor.
   */
  function openAndPick() {
    hot.selectCell(0, 0);

    const editor = hot.getActiveEditor();

    editor.beginEditing();

    const checkbox = editor.dropdownContainerElement.querySelector('input[type="checkbox"]');

    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));

    return editor;
  }

  /**
   * Hides the list the way a scroll that takes the cell out of the rendered range does.
   *
   * @param {object} editor The editor.
   */
  function hideForScroll(editor) {
    const rect = jest.spyOn(editor, 'getEditedCellRect').mockReturnValue(null);

    editor.refreshDimensions();
    rect.mockRestore();
  }

  /**
   * Waits until the grid calls the validator: it queues the validation on a timeout. Call it right after the
   * step that saves, before that timeout runs.
   *
   * @returns {Promise<void>}
   */
  function validationQueued() {
    return new Promise((resolve) => {
      onValidatorCalled = resolve;
    });
  }

  /**
   * Gives every held answer.
   *
   * @param {boolean} isValid The answer.
   */
  function answerAll(isValid) {
    answers.splice(0).forEach(callback => callback(isValid));
  }

  it('marks the rejection of a pick it saved before the hide, and keeps the mark when the list returns', async() => {
    const editor = openAndPick();

    await validationQueued();
    hideForScroll(editor);

    expect(answers.length).toBe(1);

    answerAll(false);

    expect(editor.getInvalidStateElement().getAttribute('aria-invalid')).toBe('true');

    hot.runHooks('afterScroll');

    expect(editor.isOpened()).toBe(true);
    expect(editor.getInvalidStateElement().getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps a rejection marked before the hide', async() => {
    const editor = openAndPick();

    await validationQueued();
    answerAll(false);
    hideForScroll(editor);
    hot.runHooks('afterScroll');

    expect(editor.isOpened()).toBe(true);
    expect(editor.getInvalidStateElement().getAttribute('aria-invalid')).toBe('true');
  });

  it('comes back while a confirm waits for its validator', async() => {
    const editor = openAndPick();

    await validationQueued();
    answerAll(true);
    editor.finishEditing(false);
    await validationQueued();
    hideForScroll(editor);

    hot.runHooks('afterScroll');

    expect(editor.state).toBe('STATE_WAITING');
    expect(editor.isOpened()).toBe(true);
    expect(editor.dropdownContainerElement.parentElement.style.display).not.toBe('none');
  });

  it('keeps the edit and its picks when a confirm it waited on is rejected while the list is hidden', async() => {
    const editor = openAndPick();

    await validationQueued();
    // The pick's own save is rejected too, so the cell keeps its stored value, and only the editor holds the pick.
    answerAll(false);
    editor.finishEditing(false);
    await validationQueued();

    expect(editor.state).toBe('STATE_WAITING');

    hideForScroll(editor);
    answerAll(false);

    expect(editor.state).toBe('STATE_EDITING');
    expect(editor.getValue()).toEqual(['Red']);
    expect(hot.getShortcutManager().getActiveContextName()).toBe('editor');

    hot.runHooks('afterScroll');

    expect(editor.isOpened()).toBe(true);
    expect(editor.dropdownContainerElement.parentElement.style.display).not.toBe('none');
  });
});
