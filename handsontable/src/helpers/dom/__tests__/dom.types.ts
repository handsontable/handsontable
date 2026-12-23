import {
  addClass,
  addEvent,
  clearTextSelection,
  closest,
  closestDown,
  empty,
  fastInnerHTML,
  fastInnerText,
  getCaretPosition,
  getCssTransform,
  getFrameElement,
  getFractionalScalingCompensation,
  getParent,
  getParentWindow,
  getScrollLeft,
  getScrollTop,
  getScrollableElement,
  getScrollbarWidth,
  getSelectionEndPosition,
  getSelectionText,
  getStyle,
  getTrimmingContainer,
  getWindowScrollLeft,
  getWindowScrollTop,
  hasAccessToParentWindow,
  hasClass,
  hasHorizontalScrollbar,
  hasVerticalScrollbar,
  hasZeroHeight,
  HTML_CHARACTERS,
  index,
  innerHeight,
  innerWidth,
  isChildOf,
  isDetached,
  isElementNode,
  isHTMLElement,
  isInput,
  isOutsideInput,
  isVisible,
  isWindow,
  matchesCSSRules,
  offset,
  outerHeight,
  outerWidth,
  overlayContainsElement,
  removeClass,
  removeEvent,
  removeTextNodes,
  resetCssTransform,
  selectElementIfAllowed,
  setCaretPosition,
  setOverlayPosition,
} from 'handsontable/helpers/dom/element';

import type { TouchListEvent, TouchPoint } from 'handsontable/helpers/dom/event';
import {
  getFirstChangedTouch,
  getTouchPointById,
  hasTouchList,
  isEvent,
  isImmediatePropagationStopped,
  isLeftClick,
  isRightClick,
  isMouseEvent,
  isTouchEvent,
  offsetRelativeTo,
  stopImmediatePropagation,
} from 'handsontable/helpers/dom/event';

const domElement = new HTMLElement();
const inputElement = new HTMLInputElement();
const domEvent = new Event('foo');
const cssRule = new CSSRule();

const htmlCharacters = HTML_CHARACTERS;

addEvent(domElement, 'foo', () => {});
addClass(domElement, ['foo', 'bar']);
clearTextSelection();
clearTextSelection(window);
closest(domElement, ['foo']);
closest(domElement, ['foo'], domElement);
closestDown(domElement, [domElement, domElement]);
closestDown(domElement, [domElement], domElement);
empty(domElement);
fastInnerHTML(domElement, 'foo');
fastInnerText(domElement, 'foo');
getCaretPosition(inputElement);
getCssTransform(domElement);
getFrameElement(window);
getParent(domElement, 1);
getParentWindow(window);
getScrollLeft(domElement);
getScrollLeft(domElement, window);
getScrollTop(domElement);
getScrollTop(domElement, window);
getScrollableElement(domElement);
getFractionalScalingCompensation();
getFractionalScalingCompensation(document);
getScrollbarWidth();
getScrollbarWidth(document);
getSelectionEndPosition(inputElement);
getSelectionText();
getSelectionText(window);
getStyle(domElement, 'foo');
getStyle(domElement, 'foo', window);
getTrimmingContainer(domElement);
getTrimmingContainer(domElement, 'x');
getTrimmingContainer(domElement, 'y');
getWindowScrollLeft();
getWindowScrollLeft(window);
getWindowScrollTop();
getWindowScrollTop(window);
hasAccessToParentWindow(window);
hasClass(domElement, 'foo');
hasHorizontalScrollbar(domElement);
hasVerticalScrollbar(domElement);
hasZeroHeight(domElement);
index(domElement);
innerHeight(domElement);
innerWidth(domElement);
isChildOf(domElement, 'foo');
isDetached(domElement);
getFirstChangedTouch(domEvent);
getTouchPointById(domEvent, 1);
hasTouchList(domEvent);
// Both helpers are published on `Handsontable.dom`, so a consumer must be able to name what they
// return rather than only destructure it - and both return the same shape.
const firstChangedTouch: TouchPoint | null = getFirstChangedTouch(domEvent);
const touchPointById: TouchPoint | null = getTouchPointById(domEvent, 1);
const touchIdentifier: number | undefined = firstChangedTouch?.identifier ?? touchPointById?.identifier;

if (hasTouchList(domEvent)) {
  const touchListEvent: TouchListEvent = domEvent;
  const stillDown: number = touchListEvent.touches.length + (touchIdentifier ?? 0);

  isTouchEvent(touchListEvent);
  void stillDown;
}
isImmediatePropagationStopped(domEvent);
isInput(domElement);
isLeftClick(domEvent);
isOutsideInput(domElement);
isRightClick(domEvent);
isTouchEvent(domEvent);
isVisible(domElement);
matchesCSSRules(domElement, cssRule);
offset(domElement);
offsetRelativeTo(domEvent, domElement);
outerHeight(domElement);
outerWidth(domElement);
overlayContainsElement('top', domElement, domElement);
removeClass(domElement, ['foo', 'bar']);
removeEvent(domElement, 'foo', () => {});
removeTextNodes(domElement);
resetCssTransform(domElement);
setCaretPosition(inputElement, 0, 0);
setOverlayPosition(domElement, 0, 0);
selectElementIfAllowed(domElement);
stopImmediatePropagation(domEvent);
isHTMLElement(domElement);

const isElement: boolean = isElementNode(domElement);
const isWindowObject: boolean = isWindow(window);
const isDomEvent: boolean = isEvent(domEvent);
const isMouse: boolean = isMouseEvent(domEvent);
