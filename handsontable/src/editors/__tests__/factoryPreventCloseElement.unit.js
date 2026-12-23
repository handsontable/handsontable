import Core from 'handsontable/core';
import { registerCellType } from 'handsontable/cellTypes/registry';
import { TextCellType } from 'handsontable/cellTypes/textType';
import { registerRenderer, baseRenderer, textRenderer } from 'handsontable/renderers';
import { editorFactory } from 'handsontable/editors/factory';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

registerCellType(TextCellType);
registerRenderer(baseRenderer);
registerRenderer(textRenderer);

describe('editorFactory `preventCloseElement`', () => {
  let container;
  let frame;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    frame = document.createElement('iframe');
    document.body.append(container, frame);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
    frame.remove();
  });

  /**
   * Prepares an editor with the given element and tells whether a `mousedown` on the element gets to the
   * element's parent, which is how the grid learns of a press outside the editor.
   *
   * @param {HTMLElement} element The element.
   * @param {HTMLElement} parent The parent to put the element in.
   * @returns {boolean} `true` when the event got to the parent.
   */
  function doesMouseDownReachParent(element, parent) {
    const onMouseDown = jest.fn();

    parent.appendChild(element);
    parent.addEventListener('mousedown', onMouseDown);

    hot = new Core(container, {
      theme: 'ht-theme-main',
      licenseKey: TEST_LICENSE_KEY,
      data: [['a']],
      editor: editorFactory({
        init(editor) {
          editor.input = editor.hot.rootDocument.createElement('input');
          editor.preventCloseElement = element;
        },
      }),
    });
    hot.init();
    hot.selectCell(0, 0);

    expect(hot.getActiveEditor().preventCloseElement).toBe(element);

    element.dispatchEvent(new element.ownerDocument.defaultView.MouseEvent('mousedown', { bubbles: true }));

    return onMouseDown.mock.calls.length > 0;
  }

  it('should keep a press inside an element of the page', () => {
    expect(doesMouseDownReachParent(document.createElement('div'), document.body)).toBe(false);
  });

  it('should keep a press inside an element an iframe created', () => {
    const { contentDocument } = frame;

    expect(doesMouseDownReachParent(contentDocument.createElement('div'), contentDocument.body)).toBe(false);
  });

  it('should keep a press inside an element the page created and an iframe holds', () => {
    expect(doesMouseDownReachParent(document.createElement('div'), frame.contentDocument.body)).toBe(false);
  });
});
