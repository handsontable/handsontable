import { AutocompleteEditor } from '../autocompleteEditor';
import { TextEditor } from '../../textEditor';

/**
 * A key that changes the typed text schedules the list's query a few milliseconds later, not at once: some
 * browsers (Firefox on Windows) hand the field its new value only after the key event, so a query that ran
 * inside the event would read stale text. The editor defers the query through the grid's
 * `_registerTimeout()`, so the test reads the delay it asks for and runs the callback the way the timer would.
 */
describe('AutocompleteEditor query delay', () => {
  const PRINTABLE_X = 88;
  const BACKSPACE = 8;
  const ARROW_DOWN = 40;
  const KEY_C = 67;

  let editor;
  let timeouts;

  /**
   * Plays a key press into the editor's `beforeKeyDown` hook.
   *
   * @param {number} keyCode The key.
   * @param {object} [modifiers] The modifier keys held.
   */
  function press(keyCode, modifiers = {}) {
    editor.onBeforeKeyDown(new KeyboardEvent('keydown', { keyCode, ...modifiers }));
  }

  beforeEach(() => {
    jest.spyOn(TextEditor.prototype, 'prepare').mockImplementation(() => {});

    timeouts = [];
    editor = new AutocompleteEditor({
      rootDocument: document,
      rootWindow: window,
      rootElement: document.createElement('div'),
      guid: 'query-delay-guid',
      isDestroyed: false,
      getSettings: () => ({ ariaTags: false }),
      addHook: jest.fn(),
      addHookOnce: jest.fn(),
      getCurrentThemeName: () => 'main',
      isRtl: () => false,
      _registerTimeout: jest.fn((callback, delay) => {
        timeouts.push({ callback, delay });

        return timeouts.length;
      }),
    });
    editor.queryChoices = jest.fn();
  });

  afterEach(() => {
    TextEditor.prototype.prepare.mockRestore();
    editor.eventManager.destroy();
  });

  it('should defer the query of a printable key by 10 ms while the editor is open', () => {
    editor._opened = true;
    press(PRINTABLE_X);

    expect(editor.hot._registerTimeout).toHaveBeenCalledTimes(1);
    expect(editor.hot._registerTimeout).toHaveBeenCalledWith(expect.any(Function), 10);
    expect(editor.queryChoices).not.toHaveBeenCalled();
  });

  it('should defer the query by 20 ms when the key opens the editor', () => {
    editor._opened = false;
    press(PRINTABLE_X);

    expect(editor.hot._registerTimeout).toHaveBeenCalledTimes(1);
    expect(editor.hot._registerTimeout).toHaveBeenCalledWith(expect.any(Function), 20);
  });

  it('should defer the query of a key that deletes text', () => {
    editor._opened = true;
    press(BACKSPACE);

    expect(editor.hot._registerTimeout).toHaveBeenCalledWith(expect.any(Function), 10);
  });

  it('should query for the text the field holds when the timer runs, not the text it held at the key', () => {
    editor._opened = true;
    editor.TEXTAREA.value = 'x';
    press(PRINTABLE_X);
    editor.TEXTAREA.value = 'xy';
    timeouts.forEach(({ callback }) => callback());

    expect(editor.queryChoices).toHaveBeenCalledTimes(1);
    expect(editor.queryChoices).toHaveBeenCalledWith('xy');
  });

  it('should not schedule a query for a key that does not change the text', () => {
    editor._opened = true;
    press(ARROW_DOWN);
    press(KEY_C, { ctrlKey: true });
    press(KEY_C, { metaKey: true });

    expect(editor.hot._registerTimeout).not.toHaveBeenCalled();
  });
});
