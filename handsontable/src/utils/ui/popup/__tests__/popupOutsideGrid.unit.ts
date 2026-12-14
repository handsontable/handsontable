import Handsontable from '../../../../index';
import EventManager from '../../../../eventManager';
import type { HotInstance } from '../../../../core/types';
import { createPopup } from '../popup';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

/**
 * A popup in a container of the grid's own document that is outside the grid's element, its
 * wrapper and its portal (a same-document `uiContainer`), on a real grid. The grid reads a press
 * there as a press outside: on the release it stops listening, whatever `outsideClickDeselects`
 * says, and the popup's shortcuts run only while the grid listens.
 *
 * @returns {object} The grid, the popup, its button, and its close callback.
 */
function setup() {
  const gridContainer = document.body.appendChild(document.createElement('div'));
  const uiContainer = document.body.appendChild(document.createElement('div'));
  const hot = new Handsontable(gridContainer, {
    data: [['A1', 'B1'], ['A2', 'B2']],
    licenseKey: TEST_LICENSE_KEY,
    outsideClickDeselects: false,
  });
  const content = document.createElement('button');
  const onClose = jest.fn();
  const popup = createPopup({
    rootDocument: document,
    eventManager: new EventManager({}),
    ariaTags: true,
    hot: hot as unknown as HotInstance,
    id: 'panel',
    content,
    container: uiContainer,
    getAnchor: () => gridContainer,
    profile: { position: 'absolute', place: () => {} },
    onClose,
    focus: { shortcutsContextName: 'popup:panel', focusOnOpen: () => content.focus() },
  });

  hot.selectCell(0, 0);
  popup.open();

  return { hot, popup, content, onClose, uiContainer };
}

/**
 * Presses and releases a mouse button on an element, without the click a left button adds.
 *
 * @param {Element} element The element.
 * @param {number} button The button: 0 for the left one, 2 for the right one.
 */
function pressAndRelease(element: Element, button: number) {
  ['mousedown', 'mouseup'].forEach((type) => {
    element.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, button }));
  });
}

describe('a popup in a container outside the grid, in the grid\'s document', () => {
  beforeEach(() => {
    jest.spyOn(document, 'hasFocus').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('keeps the grid listening after a press inside it', () => {
    const { hot, popup, content } = setup();

    pressAndRelease(content, 0);

    expect(popup.isOpened()).toBe(true);
    expect(hot.isListening()).toBe(true);

    popup.destroy();
    hot.destroy();
  });

  it('closes on Escape after a right press inside it, which sends no click', () => {
    const { hot, popup, content, onClose } = setup();

    pressAndRelease(content, 2);
    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));

    expect(onClose.mock.calls).toEqual([['escape']]);

    popup.destroy();
    hot.destroy();
  });

  it('leaves a grid that stopped listening alone after a press outside the popup', () => {
    const { hot, popup } = setup();
    const pageButton = document.body.appendChild(document.createElement('button'));

    pageButton.focus();
    pressAndRelease(pageButton, 0);

    expect(popup.isOpened()).toBe(false);
    expect(hot.isListening()).toBe(false);

    popup.destroy();
    hot.destroy();
  });
});
