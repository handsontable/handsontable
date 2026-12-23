import {
  addClass,
  getFrameElement,
  getParentWindow,
  normalizeClassNames,
  closest,
  closestDown,
  getParent,
  getScrollbarWidth,
  getScrollLeft,
  getScrollTop,
  getFractionalScalingCompensation,
  hasClass,
  isInput,
  isInternalElement,
  isBottomMostColumnHeader,
  removeAttribute,
  removeClass,
  selectElementIfAllowed,
  setAttribute,
  fastInnerHTML,
  fastInnerText,
  getCellContentRoot,
  CELL_CLIP_CLASS,
  HTML_CHARACTERS,
  isVisible,
  findFirstParentWithClass,
  makeElementContentEditableAndSelectItsContent,
  removeContentEditableFromElementAndDeselect,
  isHTMLElement,
  isHTMLInputElement,
  isHTMLTableCellElement,
  isElementNode,
  isWindow,
  isChildOf,
  matchesCSSRules,
  innerWidth,
  innerHeight,
  getStyle,
  hasVerticalScrollbar,
  hasHorizontalScrollbar,
  isShadowRoot,
  getComposedEventTargetEl,
  standsBehindRowHeader,
  isStartGapCovered,
  isTopGapCovered,
  getDeepActiveElement,
  getShadowHostChain,
  outerHeight,
  outerWidth,
  getTrimmingContainer,
  getFixedContainingBlockRect,
  observeVisibilityChangeOnce,
  setCaretPosition,
} from 'handsontable/helpers/dom/element';
import { setPlatformMeta } from 'handsontable/helpers/browser';

/**
 * Appends an empty iframe, whose window has DOM constructors of its own.
 */
function createFrame() {
  const frame = document.createElement('iframe');

  document.body.appendChild(frame);

  return { frame, frameDocument: frame.contentDocument!, frameWindow: frame.contentWindow! };
}

describe('DomElement helper', () => {
  //
  // Handsontable.helper.isInput
  //
  describe('isInput', () => {
    it('should return true for inputs, selects, and textareas', () => {
      expect(isInput(document.createElement('input'))).toBe(true);
      expect(isInput(document.createElement('select'))).toBe(true);
      expect(isInput(document.createElement('textarea'))).toBe(true);
    });

    it('should return true for contentEditable elements', () => {
      const div = document.createElement('div');

      div.contentEditable = 'true';

      expect(isInput(div)).toBe(true);
    });
  });

  describe('isInternalElement', () => {
    /**
     * Builds `<div class="handsontable">` (the grid root) holding one clone, optionally inside a rail
     * the way a window-scrolled grid pins its inline-start clones, and a cell inside the clone.
     *
     * @param {boolean} railed Whether the clone sits inside a rail.
     * @returns {{ root: HTMLElement, cell: HTMLElement }}
     */
    function buildGrid(railed: boolean) {
      const root = document.createElement('div');
      const clone = document.createElement('div');
      const cell = document.createElement('td');

      root.className = 'handsontable';
      clone.className = 'ht_clone_inline_start handsontable';
      clone.appendChild(document.createElement('table')).appendChild(cell);

      if (railed) {
        const rail = document.createElement('div');

        rail.className = 'htOverlayRail';
        rail.appendChild(clone);
        root.appendChild(rail);
      } else {
        root.appendChild(clone);
      }

      return { root, cell };
    }

    it('should recognize a cell of a clone standing directly in the grid root', () => {
      const { root, cell } = buildGrid(false);

      expect(isInternalElement(cell, root)).toBe(true);
    });

    it('should recognize a cell of a clone pinned inside a rail', () => {
      // DEV-127: while the window scrolls the grid sideways, the inline-start clones sit one level
      // deeper. Copy/paste and the focus handling ask this helper, so answering `false` here made
      // frozen and header cells read as foreign.
      const { root, cell } = buildGrid(true);

      expect(isInternalElement(cell, root)).toBe(true);
    });

    it('should not claim a cell of a grid nested inside a cell of the outer grid', () => {
      const outer = buildGrid(true);
      const nested = buildGrid(true);

      outer.cell.appendChild(nested.root);

      expect(isInternalElement(nested.cell, outer.root)).toBe(false);
      expect(isInternalElement(nested.cell, nested.root)).toBe(true);
    });

    it('should step over the rail and no further', () => {
      // A rail step that climbed one level too far would answer for the element holding the grid.
      const { root, cell } = buildGrid(true);
      const host = document.createElement('div');

      host.appendChild(root);

      expect(isInternalElement(cell, host)).toBe(false);
    });
  });

  describe('isBottomMostColumnHeader', () => {
    it('should return true for header spanning to the bottom-most row', () => {
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const firstRow = document.createElement('tr');
      const secondRow = document.createElement('tr');
      const rowspannedHeader = document.createElement('th');

      rowspannedHeader.setAttribute('rowspan', '2');
      firstRow.appendChild(rowspannedHeader);
      secondRow.appendChild(document.createElement('th'));
      thead.appendChild(firstRow);
      thead.appendChild(secondRow);
      table.appendChild(thead);

      expect(isBottomMostColumnHeader(rowspannedHeader)).toBe(true);
    });

    it('should return false for hidden or missing header elements', () => {
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const row = document.createElement('tr');
      const hiddenHeader = document.createElement('th');
      const hiddenByDisplayHeader = document.createElement('th');

      hiddenHeader.classList.add('hiddenHeader');
      hiddenByDisplayHeader.style.display = 'none';
      row.appendChild(hiddenHeader);
      row.appendChild(hiddenByDisplayHeader);
      thead.appendChild(row);
      table.appendChild(thead);

      expect(isBottomMostColumnHeader(hiddenHeader)).toBe(false);
      expect(isBottomMostColumnHeader(hiddenByDisplayHeader)).toBe(false);
      expect(isBottomMostColumnHeader(null)).toBe(false);
    });
  });

  //
  // Handsontable.helper.closest
  //
  describe('closest', () => {
    describe('catching errors', () => {
      it('should return null if element is falsy (null, undefined)', () => {
        expect(closest()).toBe(null);
        expect(closest(null)).toBe(null);
      });

      it('should return null if element is not valid', () => {
        expect(closest(123)).toBe(null);
        expect(closest('123')).toBe(null);
        expect(closest(true)).toBe(null);
        expect(closest({})).toBe(null);
      });
    });

    describe('lookup for the closest element', () => {
      let wrapper = null;

      beforeEach(() => {
        wrapper = document.createElement('div');
      });

      afterEach(() => {
        wrapper = null;
      });

      it('should return element itself if the searched elment is the same one', () => {
        wrapper.innerHTML = '<a><b><c></c></b></a>';

        const element = wrapper.querySelector('c');

        expect(closest(element, [element])).toBe(element);
        expect(closest(element, ['C'])).toBe(element);
      });

      it('should return element declared in nodes as string', () => {
        wrapper.innerHTML = '<a><b><c></c></b></a>';

        const element = wrapper.querySelector('c');

        expect(closest(element, ['B'])).toBe(wrapper.querySelector('b'));
      });

      it('should return null if declared nodes are passed as lowercase string', () => {
        wrapper.innerHTML = '<a><b><c></c></b></a>';

        const element = wrapper.querySelector('c');

        expect(closest(element, ['b'])).toBe(null);
      });

      it('should return null if the searched element is also an until element', () => {
        wrapper.innerHTML = '<a><b><c></c></b></a>';

        const element = wrapper.querySelector('c');
        const nodes = ['a', 'b'];
        const until = element;

        expect(closest(element, nodes, until)).toBe(null);
      });

      it('should return null if doesn\'t find any element fitting to the nodes\' list', () => {
        wrapper.innerHTML = '<a><b><c></c></b></a>';

        const element = wrapper.querySelector('c');
        const nodes = ['x', 'y', 'z'];

        expect(closest(element, nodes)).toBe(null);
      });

      it('should return null if the searched element lies over until element', () => {
        wrapper.innerHTML = '<a><b><c></c></b></a>';

        const element = wrapper.querySelector('c');
        const nodes = ['A'];
        const until = wrapper.querySelector('b');

        expect(closest(element, nodes, until)).toBe(null);
      });

      it('should return the closest parent from the starting element', () => {
        wrapper.innerHTML = '<a><b><c></c></b></a>';

        const parentA = wrapper.querySelector('a');
        const parentB = wrapper.querySelector('b');
        const element = wrapper.querySelector('c');
        const nodes = [parentA, parentB];

        expect(closest(element, nodes)).toBe(parentB);
      });

      it('should not throw an error if window is starting element', () => {
        wrapper.innerHTML = '<a><b><c></c></b></a>';

        const element = window;
        const nodes = ['A'];
        const until = wrapper.querySelector('b');

        expect(closest(element, nodes, until)).toBe(null);
      });
    });
  });

  //
  // Handsontable.helper.closestDown
  //
  describe('findFirstParentWithClass', () => {
    const test1 = '<div class="wrapper1"><table><tbody><tr class="ht-test-sth">' +
      '<td>test1</td></tr></tbody></table></div>';
    const test2 = `<div><table class="test2 test2-2"><tbody class="ht-test-sth ht-test-sth2"><tr>' +
      '<td>test2${test1}</td></tr></tbody></table></div>`;

    it('should return the closest parent with the provided class', () => {
      const wrapper1 = document.createElement('div');
      const wrapper2 = document.createElement('div');

      wrapper1.innerHTML = test1;
      wrapper2.innerHTML = test2;

      const td1 = wrapper1.querySelector('td');
      const td2 = wrapper2.querySelector('td');

      expect(findFirstParentWithClass(td1, 'ht-test-sth').element).toBe(wrapper1.querySelector('.ht-test-sth'));
      expect(findFirstParentWithClass(td1, 'ht-test-sth').classNames).toEqual(['ht-test-sth']);
      expect(findFirstParentWithClass(td1, 'wrapper1').element).toBe(wrapper1.querySelector('.wrapper1'));
      expect(findFirstParentWithClass(td1, 'wrapper1').classNames).toEqual(['wrapper1']);

      expect(findFirstParentWithClass(td2, 'ht-test-sth').element).toBe(wrapper2.querySelector('.ht-test-sth'));
      expect(findFirstParentWithClass(td2, 'ht-test-sth').classNames).toEqual(['ht-test-sth']);
      expect(findFirstParentWithClass(td2, 'test2').element).toBe(wrapper2.querySelector('.test2'));
      expect(findFirstParentWithClass(td2, 'test2').classNames).toEqual(['test2']);
    });

    it('should return the closest parent with a class that matches the provided regex', () => {
      const wrapper1 = document.createElement('div');
      const wrapper2 = document.createElement('div');

      wrapper1.innerHTML = test1;
      wrapper2.innerHTML = test2;

      const td1 = wrapper1.querySelector('td');
      const td2 = wrapper2.querySelector('td');

      expect(findFirstParentWithClass(td1, /xt-test-(.*)/).element).toBe(undefined);
      expect(findFirstParentWithClass(td1, /xt-test-(.*)/).classNames).toEqual([]);
      expect(findFirstParentWithClass(td1, /vrapper(.*)/).element).toBe(undefined);
      expect(findFirstParentWithClass(td1, /vrapper(.*)/).classNames).toEqual([]);

      expect(findFirstParentWithClass(td2, /xt-test-(.*)/).element).toBe(undefined);
      expect(findFirstParentWithClass(td2, /xt-test-(.*)/).classNames).toEqual([]);
      expect(findFirstParentWithClass(td2, /xtest2(.*)/).element).toBe(undefined);
      expect(findFirstParentWithClass(td2, /xtest2(.*)/).classNames).toEqual([]);
    });

    it('should return `undefined` as the element and an empty array as the class list array if no elements were found', () => {
      const wrapper1 = document.createElement('div');
      const wrapper2 = document.createElement('div');

      wrapper1.innerHTML = test1;
      wrapper2.innerHTML = test2;

      const td1 = wrapper1.querySelector('td');
      const td2 = wrapper2.querySelector('td');

      expect(findFirstParentWithClass(td1, /ht-test-(.*)/).element).toBe(wrapper1.querySelector('.ht-test-sth'));
      expect(findFirstParentWithClass(td1, /ht-test-(.*)/).classNames).toEqual(['ht-test-sth']);
      expect(findFirstParentWithClass(td1, /wrapper(.*)/).element).toBe(wrapper1.querySelector('.wrapper1'));
      expect(findFirstParentWithClass(td1, /wrapper(.*)/).classNames).toEqual(['wrapper1']);

      expect(findFirstParentWithClass(td2, /ht-test-(.*)/).element).toBe(wrapper2.querySelector('.ht-test-sth'));
      expect(findFirstParentWithClass(td2, /ht-test-(.*)/).classNames).toEqual(['ht-test-sth', 'ht-test-sth2']);
      expect(findFirstParentWithClass(td2, /test2(.*)/).element).toBe(wrapper2.querySelector('.test2'));
      expect(findFirstParentWithClass(td2, /test2(.*)/).classNames).toEqual(['test2', 'test2-2']);
    });
  });

  //
  // Handsontable.helper.closestDown
  //
  describe('closestDown', () => {
    const test1 = '<div class="wrapper1"><table><tbody><tr>' +
      '<td class="test1">test1</td></tr></tbody></table></div>';
    const test2 = `<div class="wrapper2"><table><tbody><tr>' +
      '<td class="test2">test2${test1}</td></tr></tbody></table></div>`;

    it('should return last TD element (starting from last child element)', () => {
      const wrapper = document.createElement('div');

      wrapper.innerHTML = test2;
      const td1 = wrapper.querySelector('.test1');
      const td2 = wrapper.querySelector('.test2');

      expect(closestDown(td1, ['TD'])).toBe(td2);
    });

    it('should return proper value depends on passed `until` element', () => {
      const td = document.createElement('td');

      td.innerHTML = test2;
      const wrapper2 = td.querySelector('.wrapper2');

      expect(closestDown(wrapper2, ['TD'])).toBe(td);
      expect(closestDown(wrapper2, ['TD'], wrapper2.firstChild)).toBe(null);
    });
  });

  //
  // Handsontable.helper.getParent
  //
  describe('getParent', () => {
    let element = null;

    beforeEach(() => {
      element = document.createElement('div');
      element.innerHTML = '<div id="a1"><ul id="a2"></ul><ul id="b2"><li id="a3">' +
        '<span id="a4">HELLO</span></li></ul></div>';
    });

    afterEach(() => {
      element = null;
    });

    it('should return the node parent only from the one level deep', () => {
      expect(getParent(element.querySelector('#a4'))).toBe(element.querySelector('#a3'));
      expect(getParent(element.querySelector('#a1'))).toBe(element);
    });

    it('should return the node parent from the defined level deep', () => {
      expect(getParent(element.querySelector('#a4'), 0)).toBe(element.querySelector('#a3'));
      expect(getParent(element.querySelector('#a4'), 1)).toBe(element.querySelector('#b2'));
      expect(getParent(element.querySelector('#a4'), 2)).toBe(element.querySelector('#a1'));
      expect(getParent(element.querySelector('#a4'), 3)).toBe(element);
      expect(getParent(element.querySelector('#a4'), 4)).toBe(null);
      expect(getParent(element.querySelector('#a4'), 5)).toBe(null);
      expect(getParent(element.querySelector('#a2'), 0)).toBe(element.querySelector('#a1'));
      expect(getParent(element.querySelector('#a2'), 1)).toBe(element);
    });
  });

  /**
   * Handsontable.helper.hasClass
   */
  describe('hasClass', () => {
    let element = null;

    beforeEach(() => {
      element = document.createElement('div');
      element.className = 'test1';
    });

    afterEach(() => {
      element = null;
    });

    it('should not throw an error when checked the element has not classList property', () => {
      expect(() => { hasClass(document, 'test2'); }).not.toThrow();
    });

    it('should return true if element has className', () => {
      expect(hasClass(element, 'test1')).toBeTruthy();
    });

    it('should return false if element has not className', () => {
      expect(hasClass(element, 'test2')).toBeFalsy();
    });

    it('should not touch the DOM element when the passed argument is empty', () => {
      const elementMock = {
        classList: {
          contains: jasmine.createSpy('classList'),
        }
      };

      hasClass(elementMock);

      expect(elementMock.classList.contains).not.toHaveBeenCalled();

      elementMock.classList.contains.calls.reset();
      hasClass(elementMock, '');

      expect(elementMock.classList.contains).not.toHaveBeenCalled();

      elementMock.classList.contains.calls.reset();
      hasClass(elementMock, []);

      expect(elementMock.classList.contains).not.toHaveBeenCalled();

      elementMock.classList.contains.calls.reset();
      hasClass(elementMock, ['']);

      expect(elementMock.classList.contains).not.toHaveBeenCalled();
    });
  });

  /**
   * Handsontable.dom.normalizeClassNames
   */
  describe('normalizeClassNames', () => {
    it('should split a space-separated string into tokens', () => {
      expect(normalizeClassNames('test1 test2 test3')).toEqual(['test1', 'test2', 'test3']);
    });

    it('should return a single-token string as a one-element array', () => {
      expect(normalizeClassNames('test1')).toEqual(['test1']);
    });

    it('should pass an array of class names through', () => {
      expect(normalizeClassNames(['test1', 'test2'])).toEqual(['test1', 'test2']);
    });

    it('should drop empty tokens produced by extra whitespace', () => {
      expect(normalizeClassNames('  test1   test2 ')).toEqual(['test1', 'test2']);
    });

    it('should drop falsy entries from an array', () => {
      expect(normalizeClassNames(['test1', '', 'test2'])).toEqual(['test1', 'test2']);
      expect(normalizeClassNames([null, undefined, 0, false, 'test1'] as unknown as string[]))
        .toEqual(['test1']);
    });

    it('should keep the same entries `addClass` would keep', () => {
      // Both go through `filterEmptyClassNames`, so the meta path and the DOM path agree on what
      // counts as a class. When they disagreed, an out-of-contract entry rendered without a hiding
      // plugin and vanished with one.
      const element = document.createElement('div');

      addClass(element, ['test1', 123, '', 'test2'] as unknown as string[]);

      // Compared as class names: `classList` stringifies what it stores, the helper does not.
      expect(normalizeClassNames(['test1', 123, '', 'test2'] as unknown as string[]).map(String))
        .toEqual(Array.from(element.classList));
    });

    it('should return an empty array for nullish and empty values', () => {
      expect(normalizeClassNames(undefined)).toEqual([]);
      expect(normalizeClassNames(null)).toEqual([]);
      expect(normalizeClassNames('')).toEqual([]);
      expect(normalizeClassNames([])).toEqual([]);
    });

    it('should produce a value that survives a join/normalize round trip', () => {
      // The hiding plugins normalize, edit, then write back `join(' ')`. Feeding that result back
      // in must be stable, otherwise repeated renders would keep rewriting the cell meta.
      const once = normalizeClassNames(['test', 'test2']);

      expect(normalizeClassNames(once.join(' '))).toEqual(once);
    });
  });

  /**
   * Handsontable.helper.addClass
   */
  describe('addClass', () => {
    let element = null;

    beforeEach(() => {
      element = document.createElement('div');
      element.className = 'test1';
    });

    afterEach(() => {
      element = null;
    });

    it('should add CSS class without removing old one', () => {
      addClass(element, 'test2');

      expect(element.className).toBe('test1 test2');
    });

    it('should add multiple CSS classes without removing old one (delimited by an empty space)', () => {
      addClass(element, 'test2 test4 test3');

      expect(element.className).toBe('test1 test2 test4 test3');
    });

    it('should add multiple CSS classes without removing old one (passed as an array)', () => {
      addClass(element, ['test2', 'test4', 'test3']);

      expect(element.className).toBe('test1 test2 test4 test3');
    });

    it('should add all CSS classes without removing old one (passed as an array)', () => {
      addClass(element, ['test2', 'test4', '', 'test3']);

      expect(element.className).toBe('test1 test2 test4 test3');
    });

    it('should not touch the DOM element when the passed argument is empty', () => {
      const elementMock = {
        classList: {
          add: jasmine.createSpy('classList'),
        }
      };

      addClass(elementMock);

      expect(elementMock.classList.add).not.toHaveBeenCalled();

      elementMock.classList.add.calls.reset();
      addClass(elementMock, '');

      expect(elementMock.classList.add).not.toHaveBeenCalled();

      elementMock.classList.add.calls.reset();
      addClass(elementMock, []);

      expect(elementMock.classList.add).not.toHaveBeenCalled();

      elementMock.classList.add.calls.reset();
      addClass(elementMock, ['']);

      expect(elementMock.classList.add).not.toHaveBeenCalled();
    });

    it('should filter empty and falsy classNames', () => {
      addClass(element, [undefined, null, '', false, 'false']); // only the last one is not filtered

      expect(element.className).toBe('test1 false');
    });
  });

  /**
   * Handsontable.helper.removeClass
   */
  describe('removeClass', () => {
    let element = null;

    beforeEach(() => {
      element = document.createElement('div');
      element.className = 'test1 test3';
    });

    afterEach(() => {
      element = null;
    });

    it('should remove CSS class without removing rest CSS classes', () => {
      removeClass(element, 'test1');

      expect(element.className).toBe('test3');
    });

    it('should remove CSS class passed as a RegExp without removing rest CSS classes', () => {
      removeClass(element, /(.*)1/);

      expect(element.className).toBe('test3');
    });

    it('should remove multiple CSS classes (delimited by an empty space)', () => {
      removeClass(element, 'test2 test3 test1');

      expect(element.className).toBe('');
    });

    it('should remove multiple CSS classes (passed as an array)', () => {
      removeClass(element, ['test2', 'test3', 'test1']);

      expect(element.className).toBe('');
    });

    it('should remove multiple CSS classes passed as regexes (in an array)', () => {
      element.className = 'test1 test2 test3 test4';

      removeClass(element, [/(.*)1/, /(.*)3/, /(.*)4/]);

      expect(element.className).toBe('test2');
    });

    it('should remove CSS multiple classes passed as a mix of regexes and strings (in an array)', () => {
      element.className = 'test1 test2 test3 test4';

      removeClass(element, [/(.*)1/, 'test3', /(.*)4/]);

      expect(element.className).toBe('test2');
    });

    it('should not touch the DOM element when the passed argument is empty', () => {
      const elementMock = {
        classList: {
          remove: jasmine.createSpy('classList'),
        }
      };

      removeClass(elementMock);

      expect(elementMock.classList.remove).not.toHaveBeenCalled();

      elementMock.classList.remove.calls.reset();
      removeClass(elementMock, '');

      expect(elementMock.classList.remove).not.toHaveBeenCalled();

      elementMock.classList.remove.calls.reset();
      removeClass(elementMock, []);

      expect(elementMock.classList.remove).not.toHaveBeenCalled();

      elementMock.classList.remove.calls.reset();
      removeClass(elementMock, ['']);

      expect(elementMock.classList.remove).not.toHaveBeenCalled();
    });
  });

  /**
   * Handsontable.helper.setAttribute
   */
  describe('setAttribute', () => {
    let element = null;

    beforeEach(() => {
      element = document.createElement('div');
      element.setAttribute('test1', 'test1-value');
    });

    afterEach(() => {
      element = null;
    });

    it('should add a single attribute', () => {
      setAttribute(element, 'test2', 'test2-value');

      expect(element.attributes.length).toBe(2);
      expect(element.attributes.test1.value).toBe('test1-value');
      expect(element.attributes.test2.value).toBe('test2-value');
    });

    it('should add multiple attributes without removing old ones (passed as an array)', () => {
      setAttribute(element, [
        ['test2', 'test2-value'],
        ['test4', 'test4-value'],
        ['test3', 'test3-value'],
      ]);

      expect(element.attributes.length).toBe(4);
      expect(element.attributes.test1.value).toBe('test1-value');
      expect(element.attributes.test2.value).toBe('test2-value');
      expect(element.attributes.test3.value).toBe('test3-value');
      expect(element.attributes.test4.value).toBe('test4-value');
    });

    it('should not touch the DOM element when the passed argument is not provided or is an empty array', () => {
      const elementMock = {
        setAttribute: jasmine.createSpy('setAttribute'),
      };

      setAttribute(elementMock);

      expect(elementMock.setAttribute).not.toHaveBeenCalled();

      elementMock.setAttribute.calls.reset();
      setAttribute(elementMock, '');

      expect(elementMock.setAttribute).not.toHaveBeenCalled();

      elementMock.setAttribute.calls.reset();
      setAttribute(elementMock, []);

      expect(elementMock.setAttribute).not.toHaveBeenCalled();

      elementMock.setAttribute.calls.reset();
      setAttribute(elementMock, ['']);

      expect(elementMock.setAttribute).not.toHaveBeenCalled();
    });
  });

  /**
   * Handsontable.helper.removeAttribute
   */
  describe('removeAttribute', () => {
    let element = null;

    beforeEach(() => {
      element = document.createElement('div');
      element.setAttribute('test1', 'test1-value');
      element.setAttribute('test2', 'test2-value');
      element.setAttribute('test3', 'test3-value');
      element.setAttribute('test4', 'test4-value');
    });

    afterEach(() => {
      element = null;
    });

    it('should remove a single attribute', () => {
      removeAttribute(element, 'test1');

      expect(element.attributes.length).toBe(3);
      expect(element.getAttributeNames()).toEqual(['test2', 'test3', 'test4']);
    });

    it('should remove attributes by passing a single regex', () => {
      removeAttribute(element, /(.*)1/);

      expect(element.attributes.length).toBe(3);
      expect(element.getAttributeNames()).toEqual(['test2', 'test3', 'test4']);
    });

    it('should remove multiple attributes (delimited by an empty space)', () => {
      removeAttribute(element, 'test2 test3 test1');

      expect(element.attributes.length).toBe(1);
      expect(element.getAttributeNames()).toEqual(['test4']);
    });

    it('should remove multiple attributes (passed as an array)', () => {
      removeAttribute(element, ['test2', 'test3', 'test1']);

      expect(element.attributes.length).toBe(1);
      expect(element.getAttributeNames()).toEqual(['test4']);
    });

    it('should remove multiple attributes by passing regexes in an array', () => {
      removeAttribute(element, [/(.*)1/, /(.*)3/, /(.*)4/]);

      expect(element.attributes.length).toBe(1);
      expect(element.getAttributeNames()).toEqual(['test2']);
    });

    it('should remove multiple attributes by passing as a mix of regexes and strings in an array', () => {
      removeAttribute(element, [/(.*)1/, 'test3', /(.*)4/]);

      expect(element.attributes.length).toBe(1);
      expect(element.getAttributeNames()).toEqual(['test2']);
    });

    it('should not touch the DOM element when the passed argument is empty', () => {
      const elementMock = {
        removeAttribute: jasmine.createSpy('removeAttribute'),
      };

      removeAttribute(elementMock);

      expect(elementMock.removeAttribute).not.toHaveBeenCalled();

      elementMock.removeAttribute.calls.reset();
      removeAttribute(elementMock, '');

      expect(elementMock.removeAttribute).not.toHaveBeenCalled();

      elementMock.removeAttribute.calls.reset();
      removeAttribute(elementMock, []);

      expect(elementMock.removeAttribute).not.toHaveBeenCalled();

      elementMock.removeAttribute.calls.reset();
      removeAttribute(elementMock, ['']);

      expect(elementMock.removeAttribute).not.toHaveBeenCalled();
    });
  });

  //
  // Handsontable.helper.selectElementIfAllowed
  //
  describe('selectElementIfAllowed', () => {
    it('should focus known textarea element', () => {
      const textarea = document.createElement('textarea');

      document.body.appendChild(textarea);

      textarea.setAttribute('data-hot-input', '');
      textarea.focus();

      const spy = spyOn(textarea, 'select');

      selectElementIfAllowed(textarea);

      expect(spy).toHaveBeenCalled();

      document.body.removeChild(textarea);
    });

    it('should not focus unknown textarea element with the same class name as HOT editor input', () => {
      const textarea = document.createElement('textarea');

      document.body.appendChild(textarea);

      textarea.className = 'handsontableInput';
      textarea.focus();

      const spy = spyOn(textarea, 'select');

      selectElementIfAllowed(textarea);

      expect(spy).not.toHaveBeenCalled();

      document.body.removeChild(textarea);
    });

    it('should not focus unknown input (bare input)', () => {
      const input = document.createElement('input');

      document.body.appendChild(input);

      input.focus();

      const spy = spyOn(input, 'focus');

      selectElementIfAllowed(input);

      expect(spy).not.toHaveBeenCalled();

      document.body.removeChild(input);
    });
  });

  //
  // Handsontable.helper.HTML_CHARACTERS
  //
  describe('HTML_CHARACTERS', () => {
    it('should not treat prose that merely contains `&` and `;` as markup', () => {
      // Every one of these matched before the pattern was narrowed, so an ordinary header label
      // took the `innerHTML` path and, under a Trusted Types policy, brought the whole grid down.
      expect(HTML_CHARACTERS.test('Smith & Sons, Ltd.; est. 1920')).toBe(false);
      expect(HTML_CHARACTERS.test('R&D; notes')).toBe(false);
      expect(HTML_CHARACTERS.test('cost: 5 & up; tax incl.')).toBe(false);
    });

    it('should not treat prose that merely contains `<` and `>` as markup', () => {
      expect(HTML_CHARACTERS.test('Score < 50 > threshold')).toBe(false);
      expect(HTML_CHARACTERS.test('<3 > 5')).toBe(false);
    });

    it('should keep reporting no markup for text with an unpaired `<`, `>`, `&` or `;`', () => {
      // These were already `false` before the narrowing. They are here as fences, not as evidence
      // of it: they hold no `<`...`>` and no `&`...`;` pair at all.
      expect(HTML_CHARACTERS.test('a < b')).toBe(false);
      expect(HTML_CHARACTERS.test('3 > 2')).toBe(false);
      expect(HTML_CHARACTERS.test('plain text')).toBe(false);
      expect(HTML_CHARACTERS.test('')).toBe(false);
    });

    it('should keep a markup declaration or processing instruction on the HTML path', () => {
      // None of these can build an element, so they are not a sink concern. They stay on the HTML
      // path because the `html` cell type and `allowHtml` sources render markup deliberately, and
      // routing them to text would print them literally where the parser used to absorb them.
      expect(HTML_CHARACTERS.test('<!-- note -->')).toBe(true);
      expect(HTML_CHARACTERS.test('<!DOCTYPE html>')).toBe(true);
      expect(HTML_CHARACTERS.test('<![CDATA[x]]>')).toBe(true);
      expect(HTML_CHARACTERS.test('<?pi?>')).toBe(true);
      // No closing `>` required, so an unterminated declaration is classified the same way.
      expect(HTML_CHARACTERS.test('<!unterminated')).toBe(true);
    });

    it('should not treat a `<` followed by neither a letter nor `!`/`?` as markup', () => {
      expect(HTML_CHARACTERS.test('< div>')).toBe(false);
      expect(HTML_CHARACTERS.test('<12>')).toBe(false);
      expect(HTML_CHARACTERS.test('<->')).toBe(false);
    });

    it('should stay linear on a long run of `<`, which `[^>]*` did not', () => {
      // `[^>]*` backtracked for over a second here, on the main thread, reachable from a paste.
      const bomb = '<a'.repeat(40000);
      const startedAt = Date.now();

      expect(HTML_CHARACTERS.test(bomb)).toBe(false);
      expect(Date.now() - startedAt).toBeLessThan(100);
    });

    it('should treat markup a parser accepts but a strict reading would not as markup', () => {
      // These all build a live element, so they MUST keep reaching the sanitizer. They are the
      // shapes a future narrowing would drop out of the sink without any other test noticing.
      expect(HTML_CHARACTERS.test('<x:y>a</x:y>')).toBe(true);
      expect(HTML_CHARACTERS.test('<svg:script>alert(1)</svg:script>')).toBe(true);
      // A `>` inside an attribute value, so the first `>` does not close the tag.
      expect(HTML_CHARACTERS.test('<img src="a>b" onerror=alert(1)>')).toBe(true);
      expect(HTML_CHARACTERS.test('<img/src=x onerror=alert(1)>')).toBe(true);
      expect(HTML_CHARACTERS.test('<IMG SRC=x ONERROR=alert(1)>')).toBe(true);
      // A `<` inside an attribute value does not end the run, so a string whose ONLY tag is
      // spelled that way lands on the text path. Accepted: text cannot inject, and excluding `<`
      // from the run is what keeps this alternative linear.
      expect(HTML_CHARACTERS.test('<a x="<">')).toBe(false);
      // With any other tag present it matches on that one, so this is genuinely the narrow case.
      expect(HTML_CHARACTERS.test('<a x="<"><b>ID</b>')).toBe(true);
    });

    it('should keep matching prose shaped like a tag, which the pattern cannot exclude', () => {
      // Documented residual, not an aspiration: excluding these needs a tag-name allowlist, which
      // would drop custom elements from headers. Pinned so the limit is visible, not surprising.
      expect(HTML_CHARACTERS.test('Type <Enter> to continue')).toBe(true);
      expect(HTML_CHARACTERS.test('<none>')).toBe(true);
      // Same on the entity side: two-plus alphanumerics and a `;` are indistinguishable by shape.
      expect(HTML_CHARACTERS.test('Ben&Jerry; cones')).toBe(true);
      // ...whereas the two-character floor does exclude this one.
      expect(HTML_CHARACTERS.test('AT&T; Inc.')).toBe(false);
    });

    it('should treat a tag as markup, opening, closing, self-closing, and upper-case alike', () => {
      expect(HTML_CHARACTERS.test('<b>ID</b>')).toBe(true);
      expect(HTML_CHARACTERS.test('</b>')).toBe(true);
      expect(HTML_CHARACTERS.test('<br/>')).toBe(true);
      expect(HTML_CHARACTERS.test('<A HREF="x">y</A>')).toBe(true);
      expect(HTML_CHARACTERS.test('<div class="x">y</div>')).toBe(true);
      expect(HTML_CHARACTERS.test('<span>test<br>test</span>')).toBe(true);
    });

    it('should treat all three forms of a character reference as markup', () => {
      expect(HTML_CHARACTERS.test('a &amp; b')).toBe(true);
      expect(HTML_CHARACTERS.test('&nbsp;')).toBe(true);
      expect(HTML_CHARACTERS.test('&lt;')).toBe(true);
      expect(HTML_CHARACTERS.test('&frac12;')).toBe(true);
      expect(HTML_CHARACTERS.test('&#169;')).toBe(true);
      expect(HTML_CHARACTERS.test('&#x1F600;')).toBe(true);
      expect(HTML_CHARACTERS.test('&#X41;')).toBe(true);
    });

    it('should admit `&#` with hexadecimal digits and no `x`, which is deliberate imprecision', () => {
      // Not a real reference, so a parser renders it literally. The two numeric forms share one
      // branch to keep the pattern within the complexity budget, and the cost is that a few
      // unrealistic strings are treated as markup - erring toward sanitizing too much.
      expect(HTML_CHARACTERS.test('&#abc;')).toBe(true);
      // Still excluded, because `g` is not a hexadecimal digit.
      expect(HTML_CHARACTERS.test('&#ghi;')).toBe(false);
    });

    it('should treat prose that also holds a real character reference as markup', () => {
      // The pattern is unanchored, so the reference is what it matches on. A narrowing that
      // anchored it would silently stop sanitizing this content.
      expect(HTML_CHARACTERS.test('Smith & Sons; &amp; more')).toBe(true);
      expect(HTML_CHARACTERS.test('prose first, then <b>markup</b>')).toBe(true);
    });

    it('should not carry the `g` flag, which would make `.test()` stateful', () => {
      // With `g`, `lastIndex` persists between calls, so the same content would be classified
      // differently depending on what was tested before it.
      expect(HTML_CHARACTERS.global).toBe(false);

      const content = '<b>ID</b>';

      expect(HTML_CHARACTERS.test(content)).toBe(true);
      expect(HTML_CHARACTERS.test(content)).toBe(true);
    });

    it('should expose no capture groups, and match only the markup it found', () => {
      // The contract worth pinning is `match[0]`. This value is public, and it used to carry three
      // groups that nothing in the grid read; renumbering them as the alternatives changed would
      // have handed consumers a silently different shape, so there are now none at all.
      expect('<b>ID</b>'.match(HTML_CHARACTERS)[0]).toBe('<b>');
      expect('a &amp; b'.match(HTML_CHARACTERS)[0]).toBe('&amp;');
      expect('&#x1F600;'.match(HTML_CHARACTERS)[0]).toBe('&#x1F600;');
      expect([...'<b>ID</b>'.match(HTML_CHARACTERS)]).toEqual(['<b>']);
    });
  });

  //
  // Handsontable.helper.fastInnerHTML
  //
  describe('fastInnerHTML', () => {
    let originalWarn;
    let warnSpy;

    beforeEach(() => {
      originalWarn = console.warn; // eslint-disable-line no-console
      warnSpy = jasmine.createSpy('warn');
      console.warn = warnSpy; // eslint-disable-line no-console
    });

    afterEach(() => {
      console.warn = originalWarn; // eslint-disable-line no-console
    });

    it('should pass the HTML through unchanged when the default sanitizer (pass-through) is used', () => {
      const elementMock = {
        innerHTML: '',
      };

      fastInnerHTML(elementMock, '<img src onerror=alert(1)>');

      expect(elementMock.innerHTML).toBe('<img src onerror=alert(1)>');

      fastInnerHTML(elementMock, '<script>alert()</script>');

      expect(elementMock.innerHTML).toBe('<script>alert()</script>');

      fastInnerHTML(elementMock, '<strong>Hello</strong> <span class="my">my <sup>world</span>2</sup>');

      expect(elementMock.innerHTML).toBe('<strong>Hello</strong> <span class="my">my <sup>world</span>2</sup>');

      fastInnerHTML(
        elementMock,
        '<meta http-equiv="refresh" content="30">This is my <a href="https://handsontable.com">link</a>'
      );

      expect(elementMock.innerHTML)
        .toBe('<meta http-equiv="refresh" content="30">This is my <a href="https://handsontable.com">link</a>');
    });

    it('should be possible to disable content sanitization', () => {
      const elementMock = {
        innerHTML: '',
      };

      fastInnerHTML(elementMock, '<img src onerror=alert(1)>', false);

      expect(elementMock.innerHTML).toBe('<img src onerror=alert(1)>');

      fastInnerHTML(elementMock, '<script>alert()</script>', false);

      expect(elementMock.innerHTML).toBe('<script>alert()</script>');

      fastInnerHTML(
        elementMock,
        '<strong>Hello</strong> <span class="my">my <sup>world</span>2</sup>',
        false,
      );

      expect(elementMock.innerHTML)
        .toBe('<strong>Hello</strong> <span class="my">my <sup>world</span>2</sup>');

      fastInnerHTML(
        elementMock,
        '<meta http-equiv="refresh" content="30">This is my <a href="https://handsontable.com">link</a>',
        false,
      );

      expect(elementMock.innerHTML)
        .toBe('<meta http-equiv="refresh" content="30">This is my <a href="https://handsontable.com">link</a>');
    });

    it('should be possible to pass a custom sanitizer function', () => {
      const elementMock = {
        innerHTML: '',
      };

      fastInnerHTML(elementMock, '<img src onerror=alert(1)>', (content) => {
        return content.replace('alert(1)', 'alert(2)');
      });

      expect(elementMock.innerHTML).toBe('<img src onerror=alert(2)>');
    });

    it('should warn once per scope when raw HTML is written with the default (implicit) sanitizer', () => {
      const elementMock = { innerHTML: '' };
      const scope = {};

      fastInnerHTML(elementMock, '<b>one</b>', true, 'header', scope);
      fastInnerHTML(elementMock, '<b>two</b>', true, 'header', scope);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(jasmine.stringMatching(/without a sanitizer/));
    });

    it('should warn again for a different scope (per-instance state)', () => {
      const elementMock = { innerHTML: '' };

      fastInnerHTML(elementMock, '<b>one</b>', true, 'header', {});
      fastInnerHTML(elementMock, '<b>two</b>', true, 'header', {});

      expect(warnSpy).toHaveBeenCalledTimes(2);
    });

    it('should NOT warn when sanitization is disabled on purpose with `false`', () => {
      const elementMock = { innerHTML: '' };

      fastInnerHTML(elementMock, '<img src onerror=alert(1)>', false, 'html', {});

      expect(elementMock.innerHTML).toBe('<img src onerror=alert(1)>');
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('should NOT warn when a function sanitizer is provided', () => {
      const elementMock = { innerHTML: '' };

      fastInnerHTML(elementMock, '<b>x</b>', content => content, 'header', {});

      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('should NOT warn when the content has no HTML characters', () => {
      const element = document.createElement('div');

      fastInnerHTML(element, 'plain text', true, 'header', {});

      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('should clear the element rather than assign an empty string when the sanitizer strips everything', () => {
      // `innerHTML` is a Trusted Types sink whatever the value, so writing `''` throws under
      // `require-trusted-types-for 'script'`. A sanitizer that strips a payload entirely must
      // leave a blank cell, not take the grid down.
      const element = document.createElement('div');
      const child = document.createElement('span');

      element.appendChild(child);

      const setter = jasmine.createSpy('innerHTML setter');

      Object.defineProperty(element, 'innerHTML', {
        configurable: true,
        get: () => '',
        set: setter,
      });

      fastInnerHTML(element, '<b>x</b>', () => '');

      expect(setter).not.toHaveBeenCalled();
      expect(element.childNodes.length).toBe(0);
    });

    it('should also clear when the sanitizer returns nothing at all', () => {
      const element = document.createElement('div');

      element.appendChild(document.createElement('span'));

      fastInnerHTML(element, '<b>x</b>', () => undefined as unknown as string);

      expect(element.childNodes.length).toBe(0);
    });

    it('should write prose holding `&` or `<` as text, and not warn about a missing sanitizer', () => {
      // A real element, not an `{ innerHTML: '' }` mock: this content takes the `fastInnerText`
      // branch, which reaches for `element.ownerDocument`.
      const element = document.createElement('div');

      fastInnerHTML(element, 'Smith & Sons, Ltd.; est. 1920', true, 'header', {});

      expect(element.childNodes.length).toBe(1);
      expect(element.childNodes[0].nodeType).toBe(Node.TEXT_NODE);
      expect(element.textContent).toBe('Smith & Sons, Ltd.; est. 1920');
      expect(warnSpy).not.toHaveBeenCalled();

      fastInnerHTML(element, 'Score < 50 > threshold', true, 'header', {});

      expect(element.querySelectorAll('*').length).toBe(0);
      expect(element.textContent).toBe('Score < 50 > threshold');
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('should NOT consult a configured sanitizer for prose holding `&` or `<`', () => {
      const element = document.createElement('div');
      const sanitizer = jasmine.createSpy('sanitizer').and.returnValue('replaced');

      fastInnerHTML(element, 'R&D; notes', sanitizer, 'header', {});

      expect(sanitizer).not.toHaveBeenCalled();
      expect(element.textContent).toBe('R&D; notes');
    });

    it('should still consult a configured sanitizer for a real character reference', () => {
      const element = document.createElement('div');
      const sanitizer = jasmine.createSpy('sanitizer').and.callFake(content => content);

      fastInnerHTML(element, 'a &amp; b', sanitizer, 'header', {});

      expect(sanitizer).toHaveBeenCalledWith('a &amp; b', 'header');
      expect(element.innerHTML).toBe('a &amp; b');
      // Decoded by the parser, which is the whole reason a real reference must reach this path.
      expect(element.textContent).toBe('a & b');
    });

    it('should still write a header holding real markup through `innerHTML`', () => {
      const element = document.createElement('div');

      fastInnerHTML(element, '<b>ID</b>', true, 'header', {});

      expect(element.querySelector('b')).not.toBe(null);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });
  });

  //
  // Handsontable.helper.fastInnerText
  //
  describe('fastInnerText', () => {
    it('should write the content as a single text node', () => {
      const element = document.createElement('div');

      fastInnerText(element, 'Smith & Sons, Ltd.; est. 1920');

      expect(element.childNodes.length).toBe(1);
      expect(element.childNodes[0].nodeType).toBe(Node.TEXT_NODE);
      expect(element.textContent).toBe('Smith & Sons, Ltd.; est. 1920');
    });

    it('should replace existing content, including element children', () => {
      const element = document.createElement('div');

      element.innerHTML = '<b>old</b>';

      fastInnerText(element, 'new');

      expect(element.childNodes.length).toBe(1);
      expect(element.querySelectorAll('*').length).toBe(0);
      expect(element.textContent).toBe('new');
    });

    it('should not parse markup in the content', () => {
      const element = document.createElement('div');

      fastInnerText(element, '<b>ID</b>');

      expect(element.querySelector('b')).toBe(null);
      expect(element.textContent).toBe('<b>ID</b>');
    });

    it('should write into the clipping wrapper when the element holds one', () => {
      const element = document.createElement('td');

      element.innerHTML = `<div class="${CELL_CLIP_CLASS}">old</div>`;

      const wrapper = element.firstElementChild;

      fastInnerText(element, 'new');

      expect(element.childNodes.length).toBe(1);
      expect(element.firstElementChild).toBe(wrapper);
      expect(wrapper?.childNodes.length).toBe(1);
      expect(wrapper?.textContent).toBe('new');
    });
  });

  //
  // Handsontable.helper.getCellContentRoot
  //
  describe('getCellContentRoot', () => {
    it('should return the element itself when it holds no wrapper', () => {
      const element = document.createElement('td');

      element.textContent = 'text';

      expect(getCellContentRoot(element)).toBe(element);
    });

    it('should return the wrapper when it is the only child', () => {
      const element = document.createElement('td');

      element.innerHTML = `<div class="${CELL_CLIP_CLASS}">text</div>`;

      expect(getCellContentRoot(element)).toBe(element.firstElementChild);
    });

    it('should return the element itself when the wrapper has siblings', () => {
      const element = document.createElement('td');

      element.innerHTML = `<i>x</i><div class="${CELL_CLIP_CLASS}">text</div>`;

      expect(getCellContentRoot(element)).toBe(element);
    });

    it('should not mistake another div for the wrapper', () => {
      const element = document.createElement('td');

      element.innerHTML = '<div class="other">text</div>';

      expect(getCellContentRoot(element)).toBe(element);
    });
  });

  //
  // Handsontable.helper.isVisible
  //
  describe('isVisible', () => {
    it('should return `false` when the element is detached from the DOM', () => {
      const element = document.createElement('div');

      expect(isVisible(element)).toBe(false);
    });

    it('should return `true` when the element is attached to the DOM', () => {
      const element = document.createElement('div');

      document.body.appendChild(element);

      expect(isVisible(element)).toBe(true);

      element.remove();
    });

    it('should return `false` when the element has "display: none"', () => {
      const element = document.createElement('div');

      element.style.display = 'none';
      document.body.appendChild(element);

      expect(isVisible(element)).toBe(false);

      element.remove();
    });

    it('should return `true` when the element has other value than "display: none"', () => {
      const element = document.createElement('div');

      document.body.appendChild(element);
      element.style.display = 'static';

      expect(isVisible(element)).toBe(true);

      element.style.display = 'absolute';

      expect(isVisible(element)).toBe(true);

      element.style.display = '';

      expect(isVisible(element)).toBe(true);

      element.remove();
    });

    it('should return `false` when the parent element has "display: none"', () => {
      const elementParent = document.createElement('div');
      const elementChild = document.createElement('div');

      elementParent.append(elementChild);
      elementParent.style.display = 'none';
      document.body.appendChild(elementParent);

      expect(isVisible(elementParent)).toBe(false);

      elementParent.remove();
    });
  });

  //
  // Handsontable.helper.isHTMLElement
  //
  describe('isHTMLElement', () => {
    it('should return `false` when the element is not na HTML Element', () => {
      const element = 3;

      expect(isHTMLElement(element)).toBe(false);
    });

    it('should return `true` when the element is an HTML Element', () => {
      const element = document.createElement('div');

      expect(isHTMLElement(element)).toBe(true);
    });

    it('should return `true` for an element built in another realm, where `instanceof` fails', () => {
      // The whole reason this helper exists. `instanceof HTMLElement` is bound to the realm the
      // calling module was loaded in, so it reports `false` for an element from an iframe - and a
      // grid rendered into an iframe is driven from the parent realm. Callers that narrow an
      // element-or-window with a bare `instanceof` therefore read a real element as "the window";
      // `Overlay#ownsWindowScroll()` did, and bound the horizontal scroll listener to the window
      // while the grid's holder was scrolling the columns.
      const frame = document.createElement('iframe');

      document.body.appendChild(frame);

      const foreignElement = frame.contentDocument!.createElement('div');

      expect(foreignElement instanceof HTMLElement).toBe(false);
      expect(isHTMLElement(foreignElement)).toBe(true);

      document.body.removeChild(frame);
    });

    it('should return `false` for a window, which is not an element on any realm', () => {
      expect(isHTMLElement(window)).toBe(false);
    });
  });

  //
  // Handsontable.helper.getScrollTop / getScrollLeft
  //
  describe('getScrollTop / getScrollLeft', () => {
    it('should read the offsets off an element', () => {
      const element = document.createElement('div');

      element.scrollTop = 12;
      element.scrollLeft = 34;

      expect(getScrollTop(element, window)).toBe(12);
      expect(getScrollLeft(element, window)).toBe(34);
    });

    it('should read the offsets off the root window when the element IS a window', () => {
      const rootWindow = { scrollY: 56, scrollX: 78 } as unknown as Window;

      expect(getScrollTop(window, rootWindow)).toBe(56);
      expect(getScrollLeft(window, rootWindow)).toBe(78);
    });

    it('should read the offsets off the root window for a window from another realm', () => {
      // A window built by another realm (an iframe driven from the parent page) is not
      // `instanceof` this realm's `Window`. A realm-bound test then fell through to reading
      // `window.scrollTop`, which is `undefined`, and the row calculators built the band from it.
      const foreignWindow = { scrollY: 56, scrollX: 78 } as unknown as Window;

      expect(foreignWindow instanceof Window).toBe(false);
      expect(getScrollTop(foreignWindow, foreignWindow)).toBe(56);
      expect(getScrollLeft(foreignWindow, foreignWindow)).toBe(78);
    });
  });

  //
  // Handsontable.helper.isHTMLInputElement
  //
  describe('isHTMLInputElement', () => {
    it('should return `false` for a regular div element', () => {
      expect(isHTMLInputElement(document.createElement('div'))).toBe(false);
    });

    it('should return `false` for a textarea element', () => {
      expect(isHTMLInputElement(document.createElement('textarea'))).toBe(false);
    });

    it('should return `false` for a select element', () => {
      expect(isHTMLInputElement(document.createElement('select'))).toBe(false);
    });

    it('should return `true` for an input element', () => {
      expect(isHTMLInputElement(document.createElement('input'))).toBe(true);
    });
  });

  //
  // Handsontable.helper.isHTMLTableCellElement
  //
  describe('isHTMLTableCellElement', () => {
    it('should return `false` for a non-object value', () => {
      expect(isHTMLTableCellElement(null)).toBe(false);
      expect(isHTMLTableCellElement(undefined)).toBe(false);
      expect(isHTMLTableCellElement(42)).toBe(false);
      expect(isHTMLTableCellElement('td')).toBe(false);
    });

    it('should return `false` for a regular div element', () => {
      expect(isHTMLTableCellElement(document.createElement('div'))).toBe(false);
    });

    it('should return `false` for a TR element', () => {
      expect(isHTMLTableCellElement(document.createElement('tr'))).toBe(false);
    });

    it('should return `false` for a TABLE element', () => {
      expect(isHTMLTableCellElement(document.createElement('table'))).toBe(false);
    });

    it('should return `true` for a TD element', () => {
      expect(isHTMLTableCellElement(document.createElement('td'))).toBe(true);
    });

    it('should return `true` for a TH element', () => {
      expect(isHTMLTableCellElement(document.createElement('th'))).toBe(true);
    });
  });

  //
  // Handsontable.dom.isElementNode
  //
  describe('isElementNode', () => {
    it('should return `true` for an element of the page and for one of an iframe', () => {
      const { frame, frameDocument } = createFrame();

      expect(isElementNode(document.createElement('div'))).toBe(true);
      expect(isElementNode(frameDocument.createElement('div'))).toBe(true);

      frame.remove();
    });

    it('should return `true` for an element of the page that an iframe holds, which `isHTMLElement()` rejects', () => {
      const { frame, frameDocument } = createFrame();
      const element = document.createElement('div');

      frameDocument.body.appendChild(element);

      expect(isHTMLElement(element)).toBe(false);
      expect(isElementNode(element)).toBe(true);

      frame.remove();
    });

    it('should be the reading of `closest()` and of `isHTMLTableCellElement()`, for a grid moved into an iframe', () => {
      const { frame, frameDocument } = createFrame();
      const table = document.createElement('table');
      const cell = table.insertRow().insertCell();

      frameDocument.body.appendChild(table);

      expect(isHTMLTableCellElement(cell)).toBe(true);
      expect(closest(cell, ['TABLE'])).toBe(table);

      frame.remove();
    });

    it('should return `false` for other nodes and for values that are no node', () => {
      expect(isElementNode(document)).toBe(false);
      expect(isElementNode(document.createTextNode('text'))).toBe(false);
      expect(isElementNode(document.createDocumentFragment())).toBe(false);
      expect(isElementNode(window)).toBe(false);
      expect(isElementNode({})).toBe(false);
      expect(isElementNode('div')).toBe(false);
      expect(isElementNode(null)).toBe(false);
      expect(isElementNode(undefined)).toBe(false);
    });
  });

  //
  // Handsontable.dom.isWindow
  //
  describe('isWindow', () => {
    it('should return `true` for the window of the page and for one of an iframe', () => {
      const { frame, frameWindow } = createFrame();

      expect(frameWindow instanceof Window).toBe(false);
      expect(isWindow(frameWindow)).toBe(true);
      expect(isWindow(window)).toBe(true);

      frame.remove();
    });

    it('should return `false` for anything else', () => {
      expect(isWindow(document)).toBe(false);
      expect(isWindow(document.createElement('div'))).toBe(false);
      expect(isWindow({ window })).toBe(false);
      expect(isWindow(null)).toBe(false);
      expect(isWindow(undefined)).toBe(false);
    });
  });

  //
  // The helpers below branch on the kind of the value they get
  //
  describe('helpers that get an object of an iframe', () => {
    it('should read the size of the window of an iframe', () => {
      const { frame, frameWindow } = createFrame();

      frameWindow.innerWidth = 321;
      frameWindow.innerHeight = 123;

      expect(innerWidth(frameWindow)).toBe(321);
      expect(innerHeight(frameWindow)).toBe(123);
      expect(getStyle(frameWindow, 'width')).toBe('321px');
      expect(getStyle(frameWindow, 'height')).toBe('123px');

      frame.remove();
    });

    it('should tell whether the window of an iframe has scrollbars', () => {
      const { frame, frameDocument, frameWindow } = createFrame();

      frameWindow.innerWidth = 100;
      frameWindow.innerHeight = 100;

      expect([hasVerticalScrollbar(frameWindow), hasHorizontalScrollbar(frameWindow)]).toEqual([false, false]);

      Object.defineProperty(frameDocument.body, 'scrollHeight', { value: 200 });
      Object.defineProperty(frameDocument.body, 'scrollWidth', { value: 200 });

      expect([hasVerticalScrollbar(frameWindow), hasHorizontalScrollbar(frameWindow)]).toEqual([true, true]);

      frame.remove();
    });

    it('should find a parent by a selector for an element and for the document of an iframe', () => {
      const { frame, frameDocument } = createFrame();
      const child = frameDocument.createElement('span');

      frameDocument.body.appendChild(child);

      expect(isChildOf(child, 'body')).toBe(true);
      expect(isChildOf(child, 'table')).toBe(false);
      expect(isChildOf(frameDocument, 'body')).toBe(false);

      frame.remove();
    });

    it('should tell a style rule by its type, which holds for a rule of an iframe', () => {
      const { frame, frameDocument } = createFrame();
      const style = frameDocument.createElement('style');
      const element = frameDocument.createElement('div');

      style.textContent = '.match { color: red; } @media print { .match { color: blue; } }';
      frameDocument.head.appendChild(style);
      element.className = 'match';
      frameDocument.body.appendChild(element);

      const [styleRule, mediaRule] = Array.from(style.sheet!.cssRules);

      expect(matchesCSSRules(element, styleRule)).toBe(true);
      expect(matchesCSSRules(element, mediaRule)).toBe(false);
      // jsdom shares one `CSSStyleRule` between the frames, so plain objects stand for the rules of another realm.
      expect(matchesCSSRules(element, { type: 1, selectorText: '.match' } as unknown as CSSRule)).toBe(true);
      // A `@page` rule has a `selectorText` as well.
      expect(matchesCSSRules(element, { type: 6, selectorText: '.match' } as unknown as CSSRule)).toBe(false);

      frame.remove();
    });

    it('should select the text of an input and of a textarea of an iframe', () => {
      const { frame, frameDocument } = createFrame();

      ['input', 'textarea'].forEach((tagName) => {
        const element = frameDocument.createElement(tagName) as HTMLInputElement | HTMLTextAreaElement;

        element.value = 'text';
        element.setAttribute('data-hot-input', '');
        frameDocument.body.appendChild(element);
        element.focus();
        element.setSelectionRange(0, 0);
        selectElementIfAllowed(element);

        expect([element.selectionStart, element.selectionEnd]).toEqual([0, 4]);
      });

      frame.remove();
    });
  });

  // Handsontable.helper.isShadowRoot
  //
  describe('isShadowRoot', () => {
    it('should return `false` for a regular HTMLElement', () => {
      expect(isShadowRoot(document.createElement('div'))).toBe(false);
    });

    it('should return `false` for a text node', () => {
      expect(isShadowRoot(document.createTextNode('hello'))).toBe(false);
    });

    it('should return `false` for a document fragment without a host', () => {
      expect(isShadowRoot(document.createDocumentFragment())).toBe(false);
    });

    it('should return `true` for a ShadowRoot attached to a host element', () => {
      const host = document.createElement('div');

      document.body.appendChild(host);
      const shadow = host.attachShadow({ mode: 'open' });

      expect(isShadowRoot(shadow)).toBe(true);

      host.remove();
    });
  });

  // Handsontable.helper.getShadowHostChain
  //
  describe('getShadowHostChain', () => {
    it('should return an empty array for an element in the light DOM', () => {
      const div = document.createElement('div');

      document.body.appendChild(div);

      expect(getShadowHostChain(div)).toEqual([]);

      div.remove();
    });

    it('should return the host chain from the closest host outward', () => {
      const outerHost = document.createElement('div');

      document.body.appendChild(outerHost);

      const outerShadow = outerHost.attachShadow({ mode: 'open' });
      const innerHost = document.createElement('div');

      outerShadow.appendChild(innerHost);

      const innerShadow = innerHost.attachShadow({ mode: 'open' });
      const leaf = document.createElement('span');

      innerShadow.appendChild(leaf);

      expect(getShadowHostChain(leaf)).toEqual([innerHost, outerHost]);

      outerHost.remove();
    });
  });

  // Handsontable.helper.getComposedEventTargetEl
  //
  describe('getComposedEventTargetEl', () => {
    /**
     * Dispatches a composed event from the node and reads the target resolved by a listener
     * bound on the document, the way the focus manager binds its own listeners.
     *
     * @param {Node} node The node to dispatch the event from.
     * @param {Function} [decorate] Callback applied to the event before it is dispatched.
     * @returns {object} The target reported by `event.target` and the resolved one.
     */
    function dispatchAndResolve(node: Node, decorate: (event: Event) => void = () => {}) {
      const result: { eventTarget: EventTarget | null, resolvedTarget: HTMLElement | null } = {
        eventTarget: null,
        resolvedTarget: null,
      };
      const listener = (event: Event) => {
        result.eventTarget = event.target;
        result.resolvedTarget = getComposedEventTargetEl(event);
      };

      document.addEventListener('focusin', listener);

      const event = new Event('focusin', { bubbles: true, composed: true });

      decorate(event);
      node.dispatchEvent(event);
      document.removeEventListener('focusin', listener);

      return result;
    }

    it('should return the event target when no shadow boundary is crossed', () => {
      const div = document.createElement('div');

      document.body.appendChild(div);

      const { eventTarget, resolvedTarget } = dispatchAndResolve(div);

      expect(eventTarget).toBe(div);
      expect(resolvedTarget).toBe(div);

      div.remove();
    });

    it('should return the element within the shadow root the event was raised on', () => {
      const host = document.createElement('div');

      document.body.appendChild(host);

      const shadow = host.attachShadow({ mode: 'open' });
      const catcher = document.createElement('div');

      shadow.appendChild(catcher);

      const { eventTarget, resolvedTarget } = dispatchAndResolve(catcher);

      expect(eventTarget).toBe(host);
      expect(resolvedTarget).toBe(catcher);

      host.remove();
    });

    it('should return the element within nested shadow roots', () => {
      const outerHost = document.createElement('div');

      document.body.appendChild(outerHost);

      const outerShadow = outerHost.attachShadow({ mode: 'open' });
      const innerHost = document.createElement('div');

      outerShadow.appendChild(innerHost);

      const innerShadow = innerHost.attachShadow({ mode: 'open' });
      const catcher = document.createElement('div');

      innerShadow.appendChild(catcher);

      const { eventTarget, resolvedTarget } = dispatchAndResolve(catcher);

      expect(eventTarget).toBe(outerHost);
      expect(resolvedTarget).toBe(catcher);

      outerHost.remove();
    });

    it('should keep the retargeted target when the composed path is collapsed to the host chain', () => {
      const host = document.createElement('div');

      document.body.appendChild(host);

      const shadow = host.attachShadow({ mode: 'open' });
      const catcher = document.createElement('div');

      shadow.appendChild(catcher);

      const { resolvedTarget } = dispatchAndResolve(catcher, (event) => {
        event.composedPath = () => [host, document.body, document.documentElement, document, window];
      });

      expect(resolvedTarget).toBe(host);

      host.remove();
    });

    it('should keep the retargeted target when the composed path leads outside of its shadow tree', () => {
      const host = document.createElement('div');
      const foreignNode = document.createElement('span');

      document.body.appendChild(host);
      document.body.appendChild(foreignNode);

      const shadow = host.attachShadow({ mode: 'open' });
      const catcher = document.createElement('div');

      shadow.appendChild(catcher);

      const { resolvedTarget } = dispatchAndResolve(catcher, (event) => {
        event.composedPath = () => [foreignNode, document.body, document.documentElement, document, window];
      });

      expect(resolvedTarget).toBe(host);

      host.remove();
      foreignNode.remove();
    });
  });

  //
  // Handsontable.helper.getDeepActiveElement
  //
  describe('getDeepActiveElement', () => {
    it('should return the document active element when no shadow DOM is involved', () => {
      const input = document.createElement('input');

      document.body.appendChild(input);
      input.focus();

      expect(getDeepActiveElement(document)).toBe(input);

      input.remove();
    });

    it('should return `document.body` when nothing is focused', () => {
      expect(getDeepActiveElement(document)).toBe(document.body);
    });

    it('should pierce an open shadow root and return the inner focused element', () => {
      const host = document.createElement('div');

      document.body.appendChild(host);

      const shadow = host.attachShadow({ mode: 'open' });
      const input = document.createElement('input');

      shadow.appendChild(input);
      input.focus();

      expect(document.activeElement).toBe(host);
      expect(getDeepActiveElement(document)).toBe(input);

      host.remove();
    });

    it('should pierce nested shadow roots', () => {
      const outerHost = document.createElement('div');

      document.body.appendChild(outerHost);

      const outerShadow = outerHost.attachShadow({ mode: 'open' });
      const innerHost = document.createElement('div');

      outerShadow.appendChild(innerHost);

      const innerShadow = innerHost.attachShadow({ mode: 'open' });
      const textarea = document.createElement('textarea');

      innerShadow.appendChild(textarea);
      textarea.focus();

      expect(document.activeElement).toBe(outerHost);
      expect(getDeepActiveElement(document)).toBe(textarea);

      outerHost.remove();
    });
  });

  //
  // Handsontable.helper.outerHeight
  //
  describe('outerHeight', () => {
    // Make sure that the value is returned from the element's offsetHeight property,
    // not from getBoundingClientRect().height. The second returns a value after applying
    // the CSS transform matrix, which when passed to element.style.height for example
    // results in a different value, hence misalignments.
    it('should return value from offsetHeight', () => {
      const elementMock = {
        offsetHeight: 100,
      };

      expect(outerHeight(elementMock)).toBe(100);
    });
  });

  //
  // Handsontable.helper.outerWidth
  //
  describe('outerWidth', () => {
    // Make sure that the value is returned from the element's offsetHeight property,
    // not from getBoundingClientRect().height. The second returns a value after applying
    // the CSS transform matrix, which when passed to element.style.height for example
    // results in a different value, hence misalignments.
    it('should return value from offsetWidth', () => {
      const elementMock = {
        offsetWidth: 100,
      };

      expect(outerWidth(elementMock)).toBe(100);
    });
  });

  //
  // Handsontable.helper.getFractionalScalingCompensation
  //
  describe('getFractionalScalingCompensation', () => {
    it('should return 0 for non-Windows platforms', () => {
      const mockDocument = {
        defaultView: {
          devicePixelRatio: 1.5
        }
      };

      setPlatformMeta({ platform: 'MacIntel' });

      expect(getFractionalScalingCompensation(mockDocument)).toBe(0);
    });

    it('should return 0 for Windows with integer devicePixelRatio', () => {
      const mockDocument = {
        defaultView: {
          devicePixelRatio: 2
        }
      };

      setPlatformMeta({ platform: 'Win32' });

      expect(getFractionalScalingCompensation(mockDocument)).toBe(0);
    });

    it('should return 2 for Windows with fractional devicePixelRatio', () => {
      const mockDocument = {
        defaultView: {
          devicePixelRatio: 1.5
        }
      };

      setPlatformMeta({ platform: 'Win32' });

      expect(getFractionalScalingCompensation(mockDocument)).toBe(2);
    });
  });

  //
  // Handsontable.helper.getScrollbarWidth
  //
  describe('getScrollbarWidth', () => {
    it('should not use the `getBoundingClientRect` method to calculate the scrollbar width', () => {
      const spy = spyOn(Element.prototype, 'getBoundingClientRect');

      getScrollbarWidth();

      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('getTrimmingContainer', () => {
    let wrapper = null;
    let base = null;

    beforeEach(() => {
      wrapper = document.createElement('div');
      base = document.createElement('div');
      wrapper.appendChild(base);
      document.body.appendChild(wrapper);
    });

    afterEach(() => {
      wrapper.parentNode.removeChild(wrapper);
      wrapper = null;
      base = null;
    });

    it('should return the window when no ancestor traps the element', () => {
      expect(getTrimmingContainer(base)).toBe(window);
    });

    it('should return the window when an ancestor clips only the horizontal axis (`overflow-x: clip`)', () => {
      // A width-constrained, window-scrolled grid sets `overflow-x: clip` on its root. That clip
      // establishes no scroll port and leaves the vertical axis scrolling with the window, so the
      // ancestor must NOT become the trimming container — otherwise the grid drops out of
      // window-scroll mode (frozen rows stop pinning, vertical virtualization stops).
      wrapper.style.overflowX = 'clip';
      wrapper.style.overflowY = 'visible';

      expect(getTrimmingContainer(base)).toBe(window);
    });

    it('should return the window when an ancestor clips only the vertical axis (`overflow-y: clip`)', () => {
      wrapper.style.overflowX = 'visible';
      wrapper.style.overflowY = 'clip';

      expect(getTrimmingContainer(base)).toBe(window);
    });

    it('should return the ancestor when it is a real horizontal scroll container (`overflow-x: auto`)', () => {
      // Only the non-scrolling `clip` value is exempt. A genuine single-axis scroll container
      // (`auto`/`scroll`) still trims and must remain the trimming container.
      wrapper.style.overflowX = 'auto';
      wrapper.style.overflowY = 'visible';

      expect(getTrimmingContainer(base)).toBe(wrapper);
    });

    it('should return the ancestor when it is a real vertical scroll container (`overflow-y: scroll`)', () => {
      wrapper.style.overflowX = 'visible';
      wrapper.style.overflowY = 'scroll';

      expect(getTrimmingContainer(base)).toBe(wrapper);
    });

    it('should return the ancestor when it clips both axes (`overflow: clip`)', () => {
      // Clipping both axes does trap the element on both axes, so it is a trimming container.
      wrapper.style.overflowX = 'clip';
      wrapper.style.overflowY = 'clip';

      expect(getTrimmingContainer(base)).toBe(wrapper);
    });

    it('should return the ancestor when it hides overflow (`overflow: hidden`)', () => {
      wrapper.style.overflow = 'hidden';

      expect(getTrimmingContainer(base)).toBe(wrapper);
    });

    it('should return the window when the two-value `overflow` shorthand clips one axis (`clip visible`)', () => {
      // The inline `overflow` shorthand can carry two values. `clip visible` means
      // `overflow-x: clip; overflow-y: visible`, so the single-axis-clip rule must apply here too —
      // the early inline path must not treat any non-`visible` shorthand as a trimming container.
      wrapper.style.overflow = 'clip visible';

      expect(getTrimmingContainer(base)).toBe(window);
    });

    it('should return the window when the two-value `overflow` shorthand clips the vertical axis (`visible clip`)', () => {
      wrapper.style.overflow = 'visible clip';

      expect(getTrimmingContainer(base)).toBe(window);
    });

    it('should return the ancestor when the `overflow` shorthand clips both axes (`clip`)', () => {
      wrapper.style.overflow = 'clip';

      expect(getTrimmingContainer(base)).toBe(wrapper);
    });

    it('should return the ancestor when the two-value `overflow` shorthand scrolls one axis (`auto visible`)', () => {
      // A real single-axis scroll container via the shorthand still trims.
      wrapper.style.overflow = 'auto visible';

      expect(getTrimmingContainer(base)).toBe(wrapper);
    });

    it('should defer to computed style for a global `overflow` keyword instead of reading it literally', () => {
      // `inherit`/`initial`/`revert`/`unset` are not concrete overflow values. The inline keyword
      // must not be treated as a (non-trimming) literal — the computed style resolves the real value
      // (here it resolves to `visible`, so the element does not trim and the window is returned).
      wrapper.style.overflow = 'inherit';

      expect(getTrimmingContainer(base)).toBe(window);
    });

    describe('per axis', () => {
      // The per-axis form answers for one axis only, so the single-axis-clip exemption of the
      // single-answer form does not apply: a root that clips the horizontal axis IS the horizontal
      // trimming container, while the vertical axis keeps its own answer (here the window).
      it('should resolve the two axes independently for an ancestor with `overflow-x: clip`', () => {
        wrapper.style.overflowX = 'clip';
        wrapper.style.overflowY = 'visible';

        expect(getTrimmingContainer(base, 'x')).toBe(wrapper);
        expect(getTrimmingContainer(base, 'y')).toBe(window);
      });

      it('should resolve the two axes independently for an ancestor with `overflow-y: clip`', () => {
        wrapper.style.overflowX = 'visible';
        wrapper.style.overflowY = 'clip';

        expect(getTrimmingContainer(base, 'x')).toBe(window);
        expect(getTrimmingContainer(base, 'y')).toBe(wrapper);
      });

      it('should resolve the two axes independently for the `clip visible` shorthand', () => {
        wrapper.style.overflow = 'clip visible';

        expect(getTrimmingContainer(base, 'x')).toBe(wrapper);
        expect(getTrimmingContainer(base, 'y')).toBe(window);
      });

      it('should return the ancestor on both axes when it clips both (`overflow: clip`)', () => {
        wrapper.style.overflow = 'clip';

        expect(getTrimmingContainer(base, 'x')).toBe(wrapper);
        expect(getTrimmingContainer(base, 'y')).toBe(wrapper);
      });

      it('should return the ancestor on both axes when it hides overflow (`overflow: hidden`)', () => {
        wrapper.style.overflow = 'hidden';

        expect(getTrimmingContainer(base, 'x')).toBe(wrapper);
        expect(getTrimmingContainer(base, 'y')).toBe(wrapper);
      });

      it('should return the ancestor on both axes for the DEV-1777 container (`overflow-x: auto; overflow-y: hidden`)', () => {
        // A single-axis scroll container next to a hidden axis traps on both, the same as the
        // single-answer form says — only `clip` beside `visible` ever differs between the forms.
        wrapper.style.overflowX = 'auto';
        wrapper.style.overflowY = 'hidden';

        expect(getTrimmingContainer(base, 'x')).toBe(wrapper);
        expect(getTrimmingContainer(base, 'y')).toBe(wrapper);
      });

      it('should skip a nearer ancestor that traps only the other axis', () => {
        // wrapper (overflow-x: clip) > middle (nothing) > base: the vertical answer walks past
        // the wrapper to the outer scroller.
        const outer = document.createElement('div');

        outer.style.overflowY = 'auto';
        outer.appendChild(wrapper);
        document.body.appendChild(outer);
        wrapper.style.overflowX = 'clip';

        expect(getTrimmingContainer(base, 'x')).toBe(wrapper);
        expect(getTrimmingContainer(base, 'y')).toBe(outer);

        outer.parentNode.removeChild(outer);
        document.body.appendChild(wrapper);
      });

      it('should return the window on both axes when no ancestor traps the element', () => {
        expect(getTrimmingContainer(base, 'x')).toBe(window);
        expect(getTrimmingContainer(base, 'y')).toBe(window);
      });

      it('should defer to computed style for a global `overflow` keyword on either axis', () => {
        wrapper.style.overflow = 'inherit';

        expect(getTrimmingContainer(base, 'x')).toBe(window);
        expect(getTrimmingContainer(base, 'y')).toBe(window);
      });
    });
  });

  describe('observeVisibilityChangeOnce', () => {
    // The shared `IntersectionObserverMock` (installed by `test/bootstrap.js`) drops the callback, so it can
    // never deliver anything. This stub keeps the callback and lets a test deliver an entry synchronously,
    // honoring `disconnect` the way a browser does - a disconnected observer delivers nothing more.
    class IntersectionObserverStub {
      static instances: IntersectionObserverStub[] = [];

      observed: Element[] = [];

      disconnectCount = 0;

      #callback: IntersectionObserverCallback;

      constructor(callback: IntersectionObserverCallback) {
        this.#callback = callback;

        IntersectionObserverStub.instances.push(this);
      }

      observe(element: Element) {
        this.observed.push(element);
      }

      unobserve() {}

      disconnect() {
        this.disconnectCount += 1;
      }

      deliver(isIntersecting: boolean) {
        if (this.disconnectCount > 0) {
          return;
        }

        this.#callback(
          [{ isIntersecting } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver
        );
      }
    }

    // `test/bootstrap.js` installs the shared mock in a `beforeAll`, so the global only exists from here on.
    let nativeIntersectionObserver: typeof IntersectionObserver;

    beforeEach(() => {
      nativeIntersectionObserver = window.IntersectionObserver;
      IntersectionObserverStub.instances = [];
      window.IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver;
    });

    // Restored here, not at the end of each test body - a failing assertion would otherwise leak the stub
    // into every later test in this file.
    afterEach(() => {
      window.IntersectionObserver = nativeIntersectionObserver;
    });

    it('should return the observer watching the element', () => {
      const element = document.createElement('div');
      const observer = observeVisibilityChangeOnce(element, () => {});

      expect(IntersectionObserverStub.instances.length).toBe(1);
      expect(observer).toBe(IntersectionObserverStub.instances[0] as unknown as IntersectionObserver);
      expect(IntersectionObserverStub.instances[0].observed).toEqual([element]);
    });

    it('should call the callback once and disconnect itself when the element becomes visible', () => {
      const element = document.createElement('div');
      const callbackSpy = jasmine.createSpy('callbackSpy');

      observeVisibilityChangeOnce(element, callbackSpy);

      IntersectionObserverStub.instances[0].deliver(true);

      expect(callbackSpy).toHaveBeenCalledTimes(1);
      expect(IntersectionObserverStub.instances[0].disconnectCount).toBe(1);
    });

    it('should not call the callback for a delivery that reports the element as not intersecting', () => {
      const element = document.createElement('div');
      const callbackSpy = jasmine.createSpy('callbackSpy');

      observeVisibilityChangeOnce(element, callbackSpy);

      IntersectionObserverStub.instances[0].deliver(false);

      expect(callbackSpy).not.toHaveBeenCalled();
      expect(IntersectionObserverStub.instances[0].disconnectCount).toBe(0);
    });

    it('should not call the callback once the returned observer is disconnected by the caller', () => {
      const element = document.createElement('div');
      const callbackSpy = jasmine.createSpy('callbackSpy');
      const observer = observeVisibilityChangeOnce(element, callbackSpy);

      observer.disconnect();

      IntersectionObserverStub.instances[0].deliver(true);

      expect(callbackSpy).not.toHaveBeenCalled();
      expect(IntersectionObserverStub.instances[0].disconnectCount).toBe(1);
    });
  });

  describe('getFixedContainingBlockRect', () => {
    /**
     * jsdom reports every rect as zero, so an ancestor is stubbed with the box it would measure.
     * What is under test is WHICH ancestor is chosen and how its padding box is derived, not the
     * browser's own layout.
     *
     * @param {HTMLElement} element The element to stub.
     * @param {object} box The rect it should report.
     */
    function stubRect(element, box) {
      element.getBoundingClientRect = () => ({
        top: box.top,
        left: box.left,
        width: box.width,
        height: box.height,
        right: box.left + box.width,
        bottom: box.top + box.height,
        x: box.left,
        y: box.top,
        toJSON() {},
      });
    }

    it('should fall back to the viewport when no ancestor establishes a containing block', () => {
      const parent = document.createElement('div');
      const child = document.createElement('div');

      parent.appendChild(child);
      document.body.appendChild(parent);
      // A real box on the parent, or this cannot fail: jsdom reports the viewport AND an unstubbed
      // rect as all zeros, so a helper that wrongly returned the parent would pass the checks below.
      stubRect(parent, { top: 100, left: 200, width: 400, height: 300 });

      const rect = getFixedContainingBlockRect(child);

      expect(rect.top).toBe(0);
      expect(rect.left).toBe(0);
      expect(rect.width).toBe(document.documentElement.clientWidth);
      expect(rect.height).toBe(document.documentElement.clientHeight);

      parent.remove();
    });

    describe('with a gutter at the inline-start edge of the viewport', () => {
      const html = document.documentElement;
      let child: HTMLElement;
      let probeBox: { left: number, width: number };
      let rectSpy: jest.SpyInstance;

      /**
       * Stubs a `documentElement` size, which is 0 in jsdom.
       *
       * @param {string} property The property to stub.
       * @param {number} value The value to report.
       */
      function stubHtml(property, value) {
        Object.defineProperty(html, property, { configurable: true, get: () => value });
      }

      beforeEach(() => {
        child = document.createElement('div');
        document.body.appendChild(child);
        // jsdom lays nothing out, so the fixed probe reports the box a browser would: the viewport
        // minus the gutter. Any other element keeps jsdom's all-zero rect.
        probeBox = { left: 15, width: 1265 };
        rectSpy = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function() {
          const isProbe = this.style.position === 'fixed';

          return {
            left: isProbe ? probeBox.left : 0,
            width: isProbe ? probeBox.width : 0,
            top: 0,
            height: 0,
            right: 0,
            bottom: 0,
            x: 0,
            y: 0,
            toJSON() {},
          };
        });
        // A window wider than the viewport is what tells the helper that a gutter may exist.
        stubHtml('clientWidth', 1265);
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
      });

      afterEach(() => {
        rectSpy.mockRestore();
        child.remove();
        Reflect.deleteProperty(html, 'clientWidth');
        Reflect.deleteProperty(window, 'innerWidth');
        html.style.removeProperty('border-left');
      });

      it('should start the fallback box where the fixed probe starts', () => {
        const rect = getFixedContainingBlockRect(child);

        expect(rect.left).toBe(15);
        expect(rect.width).toBe(1265);
      });

      it('should take the width of the probe too, so a reserved gutter on both edges is excluded', () => {
        probeBox = { left: 15, width: 1250 };

        const rect = getFixedContainingBlockRect(child);

        expect(rect.left).toBe(15);
        expect(rect.width).toBe(1250);
      });

      it('should not adjust the probe by a border of the html element', () => {
        // Firefox reports `clientLeft` 0 for such a border and Chromium 4, so the probe is the only
        // answer that holds in both.
        html.style.borderLeft = '4px solid';

        expect(getFixedContainingBlockRect(child).left).toBe(15);
      });

      it('should leave no probe in the document', () => {
        getFixedContainingBlockRect(child);

        expect(html.querySelector('[style*="position: fixed"]')).toBeNull();
      });

      it('should not probe when the window is no wider than the viewport', () => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1265 });

        const rect = getFixedContainingBlockRect(child);

        expect(rect.left).toBe(0);
        expect(rect.width).toBe(1265);
        expect(rectSpy).not.toHaveBeenCalled();
      });

      it('should fall back to the viewport when the probe measures nothing', () => {
        probeBox = { left: 0, width: 0 };

        const rect = getFixedContainingBlockRect(child);

        expect(rect.left).toBe(0);
        expect(rect.width).toBe(1265);
      });

      it('should ignore the gutter when an ancestor establishes the containing block', () => {
        const ancestor = document.createElement('div');

        ancestor.style.transform = 'translate(-50%, -50%)';
        ancestor.appendChild(child);
        document.body.appendChild(ancestor);
        stubRect(ancestor, { top: 100, left: 200, width: 400, height: 300 });

        try {
          expect(getFixedContainingBlockRect(child).left).toBe(200);
        } finally {
          ancestor.remove();
        }
      });
    });

    // Only the properties jsdom carries through to `getComputedStyle`. It drops `perspective` and
    // `backdrop-filter` from the cascade entirely (the inline value is kept, the computed one comes
    // back empty), so those two cannot be exercised here even though every browser honours them and
    // the helper checks them. `tests/e2e/dropdown-editor-clip.spec.ts` covers the real behavior.
    // Every `will-change` value below was measured to anchor a fixed child in Chrome.
    // `container-type` is deliberately absent: no current engine makes it a containing block (see
    // the helper), and jsdom drops it too, so the browser case in the clip spec is what pins that.
    it.each([
      ['transform', 'translate(-50%, -50%)'],
      ['filter', 'saturate(1.2)'],
      ['willChange', 'transform'],
      ['willChange', 'translate'],
      ['willChange', 'rotate'],
      ['willChange', 'scale'],
      ['willChange', 'backdrop-filter'],
      ['willChange', 'contain'],
      ['contain', 'paint'],
    ])('should return the padding box of an ancestor with %s: %s', (prop, value) => {
      const ancestor = document.createElement('div');
      const child = document.createElement('div');

      ancestor.style[prop] = value;
      ancestor.style.borderStyle = 'solid';
      ancestor.style.borderTopWidth = '3px';
      ancestor.style.borderLeftWidth = '5px';
      ancestor.style.borderBottomWidth = '3px';
      ancestor.style.borderRightWidth = '5px';
      ancestor.appendChild(child);
      document.body.appendChild(ancestor);
      stubRect(ancestor, { top: 100, left: 200, width: 400, height: 300 });

      const rect = getFixedContainingBlockRect(child);

      // The border is not part of the containing block, so it is peeled off every side.
      expect(rect.top).toBe(103);
      expect(rect.left).toBe(205);
      expect(rect.width).toBe(390);
      expect(rect.height).toBe(294);

      ancestor.remove();
    });

    it('should ignore a `contain` value that contains neither layout nor paint', () => {
      const ancestor = document.createElement('div');
      const child = document.createElement('div');

      ancestor.style.contain = 'size';
      ancestor.appendChild(child);
      document.body.appendChild(ancestor);
      stubRect(ancestor, { top: 100, left: 200, width: 400, height: 300 });

      expect(getFixedContainingBlockRect(child).top).toBe(0);

      ancestor.remove();
    });

    it('should ignore a `will-change` hint that names no containing-block property', () => {
      const ancestor = document.createElement('div');
      const child = document.createElement('div');

      ancestor.style.willChange = 'opacity';
      ancestor.appendChild(child);
      document.body.appendChild(ancestor);
      stubRect(ancestor, { top: 100, left: 200, width: 400, height: 300 });

      expect(getFixedContainingBlockRect(child).top).toBe(0);

      ancestor.remove();
    });

    it('should cross a shadow boundary to reach a host-page ancestor', () => {
      // The case core stamps `ht-shadow-dom` for. `parentElement` returns null at a ShadowRoot,
      // so a walk built on it would stop inside the shadow tree and miss the modal entirely.
      const modal = document.createElement('div');
      const host = document.createElement('div');

      modal.style.transform = 'translate(-50%, -50%)';
      modal.appendChild(host);
      document.body.appendChild(modal);
      stubRect(modal, { top: 100, left: 200, width: 400, height: 300 });

      const shadow = host.attachShadow({ mode: 'open' });
      const inner = document.createElement('div');

      shadow.appendChild(inner);

      const rect = getFixedContainingBlockRect(inner);

      expect(rect.top).toBe(100);
      expect(rect.left).toBe(200);
      expect(rect.width).toBe(400);
      expect(rect.height).toBe(300);

      modal.remove();
    });

    it('should pick the NEAREST establishing ancestor', () => {
      const outer = document.createElement('div');
      const inner = document.createElement('div');
      const child = document.createElement('div');

      outer.style.transform = 'translateX(10px)';
      inner.style.filter = 'blur(1px)';
      outer.appendChild(inner);
      inner.appendChild(child);
      document.body.appendChild(outer);
      stubRect(outer, { top: 10, left: 10, width: 900, height: 900 });
      stubRect(inner, { top: 50, left: 60, width: 300, height: 200 });

      const rect = getFixedContainingBlockRect(child);

      expect(rect.top).toBe(50);
      expect(rect.left).toBe(60);

      outer.remove();
    });
  });

  describe('setCaretPosition', () => {
    it('should set the selection range on a text input', () => {
      const input = document.createElement('input');

      input.value = 'abcdef';
      document.body.appendChild(input);

      setCaretPosition(input, 2, 4);

      expect(input.selectionStart).toBe(2);
      expect(input.selectionEnd).toBe(4);
      expect(document.activeElement).toBe(input);

      input.remove();
    });

    it.each(['date', 'time', 'datetime-local', 'number'])(
      'should focus an input of type "%s" without throwing, as it does not support selection (DEV-3049)',
      (type) => {
        const input = document.createElement('input');

        input.setAttribute('type', type);
        document.body.appendChild(input);

        expect(() => setCaretPosition(input, 0, 0)).not.toThrow();
        expect(document.activeElement).toBe(input);

        input.remove();
      }
    );
  });

  describe('standsBehindRowHeader', () => {
    const buildRow = (...tags: string[]) => {
      const row = document.createElement('tr');

      tags.forEach(tag => row.appendChild(document.createElement(tag)));

      return row;
    };

    it('should be true for a cell whose previous sibling is a row header', () => {
      const row = buildRow('th', 'td', 'td');

      expect(standsBehindRowHeader(row.children[1] as HTMLElement)).toBe(true);
    });

    it('should be false for a cell whose previous sibling is another cell', () => {
      const row = buildRow('th', 'td', 'td');

      expect(standsBehindRowHeader(row.children[2] as HTMLElement)).toBe(false);
    });

    it('should be false for the first cell of a row without row headers', () => {
      const row = buildRow('td', 'td');

      expect(standsBehindRowHeader(row.children[0] as HTMLElement)).toBe(false);
    });
  });

  describe('isStartGapCovered', () => {
    const cell = (left: number) => ({ left, right: left + 50 });

    it.each([
      ['an overlay that reaches into the cell', 70, 66, true],
      ['an overlay that ends exactly where the cell starts', 66, 66, true],
      ['an overlay that ends within the half pixel of tolerance', 65.6, 66, true],
      ['an overlay that ends a pixel before the cell', 65, 66, false],
      ['an overlay that ends half a pixel before the cell', 65.5, 66, false],
    ])('should answer for %s in a left to right grid', (_, overlayRight, cellLeft, expected) => {
      expect(isStartGapCovered(cell(cellLeft), { left: 0, right: overlayRight }, false)).toBe(expected);
    });

    it.each([
      ['an overlay that reaches into the cell', 96, 100, true],
      ['an overlay that starts exactly where the cell ends', 150, 100, true],
      ['an overlay that starts within the half pixel of tolerance', 150.4, 100, true],
      ['an overlay that starts half a pixel after the cell', 150.5, 100, false],
      ['an overlay that starts a pixel after the cell', 151, 100, false],
    ])('should answer for %s in a right to left grid', (_, overlayLeft, cellLeft, expected) => {
      expect(isStartGapCovered(cell(cellLeft), { left: overlayLeft, right: 400 }, true)).toBe(expected);
    });
  });

  describe('isTopGapCovered', () => {
    const cell = (top: number) => ({ top, bottom: top + 23 });

    it.each([
      ['an overlay that reaches into the cell', 73, 70, true],
      ['an overlay that ends exactly where the cell starts', 70, 70, true],
      ['an overlay that ends within the half pixel of tolerance', 69.6, 70, true],
      ['an overlay that ends half a pixel above the cell', 69.5, 70, false],
      ['an overlay that ends a pixel above the cell', 69, 70, false],
    ])('should answer for %s', (_, overlayBottom, cellTop, expected) => {
      expect(isTopGapCovered(cell(cellTop), { top: 0, bottom: overlayBottom })).toBe(expected);
    });
  });

  describe('makeElementContentEditableAndSelectItsContent / removeContentEditableFromElementAndDeselect', () => {
    let cell: HTMLTableCellElement;

    beforeEach(() => {
      const row = document.createElement('tr');

      cell = document.createElement('td');
      cell.innerHTML = 'Product <b>01</b>';
      row.appendChild(cell);
      document.body.appendChild(document.createElement('table')).appendChild(row);
    });

    afterEach(() => {
      window.getSelection()?.removeAllRanges();
      document.body.textContent = '';
    });

    it('should select the content and mark the selection invisible with the class and the marker attribute', () => {
      makeElementContentEditableAndSelectItsContent(cell);

      expect(cell.getAttribute('contenteditable')).toBe('true');
      expect(cell.getAttribute('aria-hidden')).toBe('true');
      expect(cell.classList.contains('invisibleSelection')).toBe(true);
      expect(cell.hasAttribute('data-ht-invisible-selection')).toBe(true);
      expect(window.getSelection()?.toString()).toBe('Product 01');
    });

    it('should add neither the class nor the marker attribute when the selection may show', () => {
      makeElementContentEditableAndSelectItsContent(cell, false);

      expect(cell.getAttribute('contenteditable')).toBe('true');
      expect(cell.classList.contains('invisibleSelection')).toBe(false);
      expect(cell.hasAttribute('data-ht-invisible-selection')).toBe(false);
    });

    it('should keep the marker attribute when a render rewrites the class list', () => {
      makeElementContentEditableAndSelectItsContent(cell);
      cell.className = 'current';

      expect(cell.hasAttribute('data-ht-invisible-selection')).toBe(true);
      expect(window.getSelection()?.toString()).toBe('Product 01');
    });

    it('should remove the selection, the attributes and the class it added', () => {
      makeElementContentEditableAndSelectItsContent(cell);
      removeContentEditableFromElementAndDeselect(cell);

      expect(cell.hasAttribute('contenteditable')).toBe(false);
      expect(cell.hasAttribute('aria-hidden')).toBe(false);
      expect(cell.classList.contains('invisibleSelection')).toBe(false);
      expect(cell.hasAttribute('data-ht-invisible-selection')).toBe(false);
      expect(window.getSelection()?.toString()).toBe('');
    });

    it('should keep the class and the marker attribute when asked to keep the class', () => {
      makeElementContentEditableAndSelectItsContent(cell);
      removeContentEditableFromElementAndDeselect(cell, false);

      expect(cell.hasAttribute('contenteditable')).toBe(false);
      expect(cell.classList.contains('invisibleSelection')).toBe(true);
      expect(cell.hasAttribute('data-ht-invisible-selection')).toBe(true);
    });

    it('should keep the selection of the document when asked not to deselect', () => {
      makeElementContentEditableAndSelectItsContent(cell);
      removeContentEditableFromElementAndDeselect(cell, true, false);

      expect(cell.hasAttribute('contenteditable')).toBe(false);
      expect(cell.hasAttribute('aria-hidden')).toBe(false);
      expect(cell.classList.contains('invisibleSelection')).toBe(false);
      expect(cell.hasAttribute('data-ht-invisible-selection')).toBe(false);
      expect(window.getSelection()?.toString()).toBe('Product 01');
    });
  });

  describe('getFrameElement', () => {
    const frames: HTMLIFrameElement[] = [];

    afterEach(() => {
      frames.splice(0).reverse().forEach(frame => frame.remove());
    });

    it('should return null for the top window', () => {
      expect(getFrameElement(window)).toBe(null);
      expect(getParentWindow(window)).toBe(null);
    });

    it('should return the iframe that holds a frame', () => {
      const frame = document.createElement('iframe');

      document.body.appendChild(frame);
      frames.push(frame);

      expect(getFrameElement(frame.contentWindow!)).toBe(frame);
      expect(getParentWindow(frame.contentWindow!)).toBe(window);
    });

    it('should return an iframe that another document created', () => {
      const other = document.createElement('iframe');

      document.body.appendChild(other);
      frames.push(other);

      const inner = other.contentDocument!.createElement('iframe');

      document.body.appendChild(inner);
      frames.push(inner);

      expect(inner instanceof HTMLIFrameElement).toBe(false);
      expect(getFrameElement(inner.contentWindow!)).toBe(inner);
      expect(getParentWindow(inner.contentWindow!)).toBe(window);
    });
  });
});
