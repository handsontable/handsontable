import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('MultiSelectEditor: the list follows its cell', () => {
  let container;
  let outside;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    outside = document.createElement('div');
    document.body.append(container, outside);
    hot = new Handsontable(container, {
      data: [[null, 'b'], [null, 'd']],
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
    outside.remove();
  });

  /**
   * Selects the multi-select cell and returns its editor with `refreshDimensions()` spied on, the
   * step every follow ends with.
   *
   * @returns {{ editor: object, refresh: jest.SpyInstance }}
   */
  function prepareEditor() {
    hot.selectCell(0, 0);

    const editor = hot.getActiveEditor();
    const refresh = jest.spyOn(editor, 'refreshDimensions');

    return { editor, refresh };
  }

  /**
   * Dispatches a `scroll` the way a scrolled element does: it does not bubble.
   *
   * @param {EventTarget} target The scrolled element.
   */
  function scroll(target) {
    target.dispatchEvent(new Event('scroll', { bubbles: false }));
  }

  it('follows the grid\'s own scroll through `afterScroll`, open or not', () => {
    const { editor, refresh } = prepareEditor();

    hot.runHooks('afterScroll');

    expect(refresh).toHaveBeenCalledTimes(1);

    editor.beginEditing();
    refresh.mockClear();
    hot.runHooks('afterScroll');

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('no longer follows the per-axis hooks the grid runs before `afterScroll`', () => {
    const { editor, refresh } = prepareEditor();

    editor.beginEditing();
    refresh.mockClear();
    hot.runHooks('afterScrollVertically');
    hot.runHooks('afterScrollHorizontally');

    expect(refresh).not.toHaveBeenCalled();
  });

  it('follows a scroll outside the grid and a resize only while the list is open', () => {
    const { editor, refresh } = prepareEditor();

    editor.beginEditing();
    refresh.mockClear();
    scroll(outside);
    hot.rootWindow.dispatchEvent(new Event('resize'));

    expect(refresh).toHaveBeenCalledTimes(2);

    editor.finishEditing(true);
    refresh.mockClear();
    scroll(outside);
    hot.rootWindow.dispatchEvent(new Event('resize'));

    expect(refresh).not.toHaveBeenCalled();
  });

  it('leaves a scroll inside the grid to the grid\'s own hook', () => {
    const { editor, refresh } = prepareEditor();

    editor.beginEditing();
    refresh.mockClear();
    scroll(hot.rootElement.querySelector('.ht_master > .wtHolder'));

    expect(refresh).not.toHaveBeenCalled();
  });
});
