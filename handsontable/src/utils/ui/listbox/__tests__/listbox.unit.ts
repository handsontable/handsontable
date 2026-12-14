import EventManager from '../../../../eventManager';
import { createListbox } from '../listbox';
import type { ListboxOption, ListboxOptions } from '../types';

const ROW_HEIGHT = 20;

/**
 * Builds a listbox over a mutable option array and renders it.
 *
 * @param {ListboxOption[]} initial The first options.
 * @param {object} [options] More listbox options.
 * @returns {object} The listbox and its parts.
 */
function listboxOf(initial: ListboxOption[], options: Partial<ListboxOptions> = {}) {
  const state = { options: initial };
  const eventManager = new EventManager({});
  const onChoose = jest.fn();
  const listbox = createListbox({
    rootDocument: document,
    eventManager,
    ariaTags: true,
    id: 'ht-1-list',
    label: 'Choices',
    getOptions: () => state.options,
    onChoose,
    ...options,
  });

  document.body.appendChild(listbox.element);
  listbox.render();

  return { listbox, state, eventManager, onChoose };
}

/**
 * Makes every list item measure as a row of 20px, and the list as a viewport of the given height,
 * as a shown list does. jsdom lays nothing out, so without it a list measures as hidden.
 *
 * @param {number} viewport The client height of a list element.
 */
function layOut(viewport: number) {
  jest.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({ top: 0, height: ROW_HEIGHT } as DOMRect);
  jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(ROW_HEIGHT);
  jest.spyOn(HTMLUListElement.prototype, 'clientHeight', 'get').mockReturnValue(viewport);
}

const option = (key: string, extra: Partial<ListboxOption> = {}): ListboxOption => ({ key, label: key, ...extra });
const manyOptions = (count: number) => Array.from({ length: count }, (_, index) => option(`o${index}`));
const drawnLabels = (element: Element) => Array.from(element.children).map(li => li.textContent);

describe('createListbox', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    document.body.replaceChildren();
  });

  describe('an option that starts a group', () => {
    it('marks the option, adds no element and no role, and follows the flag on a re-render', () => {
      const { listbox, state } = listboxOf([
        option('Red'), { ...option('Green'), separated: true }, option('Blue'),
      ]);
      const read = () => Array.from(listbox.element.children)
        .map(li => [li.getAttribute('role'), li.classList.contains('ht-listbox__option--separated')]);

      expect(read()).toEqual([['option', false], ['option', true], ['option', false]]);

      state.options = [option('Red'), option('Green'), { ...option('Blue'), separated: true }];
      listbox.render();

      expect(read()).toEqual([['option', false], ['option', false], ['option', true]]);
    });

    it('does not change which options the current option moves through', () => {
      const { listbox } = listboxOf([option('Red'), { ...option('Green'), separated: true }, option('Blue')]);

      listbox.model.setActive(0);
      listbox.model.toNext();

      expect(listbox.model.getActive()).toBe(1);
    });
  });

  describe('a chosen option apart from the current one', () => {
    it('marks the chosen option as selected and does not move the mark with the current option', () => {
      let chosen = 0;
      const { listbox } = listboxOf([option('Red'), option('Green'), option('Blue')], {
        isSelected: (item, index) => index === chosen,
      });
      const items = () => Array.from(listbox.element.children);
      const read = () => items().map(li => [
        li.getAttribute('aria-selected'), li.hasAttribute('data-ht-selected'), li.hasAttribute('data-ht-active'),
      ]);

      listbox.model.setActive(2);

      expect(read()).toEqual([['true', true, false], ['false', false, false], ['false', false, true]]);

      // The owner chose another option: a render marks it.
      chosen = 1;
      listbox.render();

      expect(read()).toEqual([['false', false, false], ['true', true, false], ['false', false, true]]);
    });

    it('writes no chosen mark, and keeps `aria-selected` on the current option, without `isSelected`', () => {
      const { listbox } = listboxOf([option('Red'), option('Green')]);

      listbox.model.setActive(1);

      expect(Array.from(listbox.element.children).map(li => [
        li.getAttribute('aria-selected'), li.hasAttribute('data-ht-selected'),
      ])).toEqual([['false', false], ['true', false]]);
    });

    it('writes the chosen mark and no `aria-selected` with ariaTags off', () => {
      const { listbox } = listboxOf([option('Red'), option('Green')], {
        ariaTags: false, isSelected: (item, index) => index === 1,
      });

      expect(Array.from(listbox.element.children).map(li => [
        li.hasAttribute('aria-selected'), li.hasAttribute('data-ht-selected'),
      ])).toEqual([[false, false], [false, true]]);
    });
  });

  describe('markup', () => {
    it('draws a named listbox of options with ids', () => {
      const { listbox } = listboxOf([option('Red'), option('Green')]);
      const { element } = listbox;

      expect(element.tagName).toBe('UL');
      expect(element.id).toBe('ht-1-list');
      expect(element.className).toBe('ht-list ht-listbox');
      expect(element.getAttribute('role')).toBe('listbox');
      expect(element.getAttribute('aria-label')).toBe('Choices');
      expect(Array.from(element.children).map(li => [li.id, li.getAttribute('role'), li.className, li.textContent]))
        .toEqual([
          ['ht-1-list-option-0', 'option', 'ht-list__item ht-listbox__option', 'Red'],
          ['ht-1-list-option-1', 'option', 'ht-list__item ht-listbox__option', 'Green'],
        ]);
      expect(listbox.getOptionId(1)).toBe('ht-1-list-option-1');
    });

    it('writes no role and no ARIA state with ariaTags off, and keeps the name and the ids', () => {
      const { listbox } = listboxOf([option('Red'), option('Green', { disabled: true })], { ariaTags: false });
      const [first, second] = Array.from(listbox.element.children);

      listbox.model.setActive(0);

      expect(listbox.element.hasAttribute('role')).toBe(false);
      expect(listbox.element.getAttribute('aria-label')).toBe('Choices');
      expect(first.hasAttribute('role')).toBe(false);
      expect(first.hasAttribute('aria-selected')).toBe(false);
      expect(first.hasAttribute('data-ht-active')).toBe(true);
      expect(first.id).toBe('ht-1-list-option-0');
      expect(second.hasAttribute('aria-disabled')).toBe(false);
      expect(second.hasAttribute('data-ht-disabled')).toBe(true);
    });

    it('marks a disabled option, and clears the mark when the option is enabled again', () => {
      const { listbox, state } = listboxOf([option('Red', { disabled: true })]);
      const li = listbox.element.children[0];

      expect(li.getAttribute('aria-disabled')).toBe('true');
      expect(li.hasAttribute('data-ht-disabled')).toBe(true);

      state.options = [option('Red')];
      listbox.render();

      expect(listbox.element.children[0]).toBe(li);
      expect(li.hasAttribute('aria-disabled')).toBe(false);
      expect(li.hasAttribute('data-ht-disabled')).toBe(false);
    });

    it('emphasizes the matched ranges and keeps the label text whole', () => {
      const { listbox } = listboxOf([option('Handsontable', { matches: [[0, 4], [8, 12]] })]);
      // What the option draws; the copy of the label beside it is the next describe's.
      const li = listbox.element.querySelector('.ht-listbox__label')!;

      expect(li.textContent).toBe('Handsontable');
      expect(Array.from(li.childNodes).map(node => [node.nodeName, node.textContent])).toEqual([
        ['STRONG', 'Hand'], ['#text', 'sont'], ['STRONG', 'able'],
      ]);
      expect(li.querySelector('strong')?.className).toBe('ht-listbox__match');
    });

    it('ignores ranges that overlap, run backwards, or leave the label', () => {
      const { listbox } = listboxOf([option('abcdef', { matches: [[4, 99], [1, 3], [2, 5], [3, 3], [-2, 0]] })]);
      const li = listbox.element.querySelector('.ht-listbox__label')!;

      // [1,3] first; [2,5] is cut to [3,5]; [4,99] is cut to [5,6].
      expect(Array.from(li.childNodes).map(node => [node.nodeName, node.textContent])).toEqual([
        ['#text', 'a'], ['STRONG', 'bc'], ['STRONG', 'de'], ['STRONG', 'f'],
      ]);
    });

    it('treats markup in a label as text', () => {
      const { listbox } = listboxOf([option('<img src=x onerror=alert(1)>')]);

      expect(listbox.element.querySelector('img')).toBeNull();
      expect(listbox.element.children[0].textContent).toBe('<img src=x onerror=alert(1)>');
    });

    it('writes no set attributes while the whole list is drawn', () => {
      const { listbox } = listboxOf(manyOptions(3), { visibleRows: 5 });

      expect(listbox.element.children[0].hasAttribute('aria-setsize')).toBe(false);
      expect(listbox.element.children[0].hasAttribute('aria-posinset')).toBe(false);
    });
  });

  describe('the current option', () => {
    it('marks the current option and unmarks the previous one', () => {
      const { listbox } = listboxOf([option('Red'), option('Green'), option('Blue')]);
      const [first, second] = Array.from(listbox.element.children);

      expect(first.getAttribute('aria-selected')).toBe('false');

      listbox.model.toNext();

      expect(first.getAttribute('aria-selected')).toBe('true');
      expect(first.hasAttribute('data-ht-active')).toBe(true);

      listbox.model.toNext();

      expect(first.getAttribute('aria-selected')).toBe('false');
      expect(first.hasAttribute('data-ht-active')).toBe(false);
      expect(second.getAttribute('aria-selected')).toBe('true');

      listbox.model.clear();

      expect(second.getAttribute('aria-selected')).toBe('false');
      expect(second.hasAttribute('data-ht-active')).toBe(false);
    });

    it('does not wrap, and reaches a disabled option', () => {
      const { listbox } = listboxOf([option('Red'), option('Green', { disabled: true })]);

      listbox.model.setActive(0);

      expect(listbox.model.toNext()).toBe(true);
      expect(listbox.model.getActive()).toBe(1);
      expect(listbox.model.toNext()).toBe(false);
    });

    it('keeps the mark on the option at the current index after a new render', () => {
      const { listbox, state } = listboxOf([option('Red'), option('Green')]);

      listbox.model.setActive(1);
      state.options = [option('Blue'), option('Red'), option('Green')];
      listbox.render();

      expect(Array.from(listbox.element.children).map(li => li.getAttribute('aria-selected')))
        .toEqual(['false', 'true', 'false']);
      expect(Array.from(listbox.element.children).map(li => li.id))
        .toEqual(['ht-1-list-option-0', 'ht-1-list-option-1', 'ht-1-list-option-2']);
    });
  });

  describe('choosing', () => {
    it('runs onChoose for a click on an option', () => {
      const { listbox, state, onChoose } = listboxOf([option('Red'), option('Green')]);

      (listbox.element.children[1] as HTMLElement).click();

      expect(onChoose).toHaveBeenCalledTimes(1);
      expect(onChoose).toHaveBeenCalledWith(state.options[1], 1);
    });

    it('runs the same onChoose from choose()', () => {
      const { listbox, state, onChoose } = listboxOf([option('Red'), option('Green')]);

      listbox.choose(0);

      expect(onChoose).toHaveBeenCalledWith(state.options[0], 0);
    });

    it('never chooses a disabled option or an index outside the list', () => {
      const { listbox, onChoose } = listboxOf([option('Red', { disabled: true })]);

      (listbox.element.children[0] as HTMLElement).click();
      listbox.choose(0);
      listbox.choose(4);
      listbox.choose(-1);

      expect(onChoose).not.toHaveBeenCalled();
    });

    it('keeps a press on the list from moving the focus off the owner', () => {
      const { listbox } = listboxOf([option('Red')]);
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

      listbox.element.children[0].dispatchEvent(press);

      expect(press.defaultPrevented).toBe(true);
      expect(listbox.element.querySelector('[tabindex]')).toBeNull();
    });
  });

  describe('a list longer than visibleRows', () => {
    it('draws a range, sizes the list, and keeps the scroll height of the whole list', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });
      const { element } = listbox;
      const first = element.children[0] as HTMLElement;
      const last = element.lastElementChild as HTMLElement;

      // Rows 0 to 4 are visible; 5 more are drawn after them.
      expect(element.children.length).toBe(10);
      expect(element.style.maxHeight).toBe('100px');
      expect(first.style.marginTop).toBe('');
      expect(last.style.marginBottom).toBe(`${90 * ROW_HEIGHT}px`);
    });

    it('counts the whole list for a screen reader', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });

      listbox.element.scrollTop = 1000;
      listbox.element.dispatchEvent(new Event('scroll'));

      const first = listbox.element.children[0];

      // Rows 50 to 54 are visible; 5 more are drawn on each side.
      expect(first.textContent).toBe('o45');
      expect(first.id).toBe('ht-1-list-option-45');
      expect(first.getAttribute('aria-setsize')).toBe('100');
      expect(first.getAttribute('aria-posinset')).toBe('46');
      expect((first as HTMLElement).style.marginTop).toBe(`${45 * ROW_HEIGHT}px`);
      expect((listbox.element.lastElementChild as HTMLElement).style.marginBottom).toBe(`${40 * ROW_HEIGHT}px`);
      expect(listbox.element.children.length).toBe(15);
    });

    it('clears the space of an option that is no longer at the edge of the range', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });
      const edge = listbox.element.lastElementChild as HTMLElement;

      expect(edge.style.marginBottom).not.toBe('');

      listbox.element.scrollTop = 60;
      listbox.element.dispatchEvent(new Event('scroll'));

      expect(edge.isConnected).toBe(true);
      expect(edge.style.marginBottom).toBe('');
    });

    it('draws an option before reveal() returns, with its id and its state', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });

      expect(document.getElementById(listbox.getOptionId(70))).toBeNull();

      listbox.model.setActive(70);
      listbox.reveal(70);

      const revealed = document.getElementById(listbox.getOptionId(70));

      expect(revealed?.textContent).toBe('o70');
      expect(revealed?.getAttribute('aria-selected')).toBe('true');
      // Row 70 ends at 1420px; the 100px viewport then starts at 1320px.
      expect(listbox.element.scrollTop).toBe(1320);
    });

    it('chooses by the index in the whole list', () => {
      layOut(100);

      const { listbox, state, onChoose } = listboxOf(manyOptions(100), { visibleRows: 5 });

      listbox.reveal(70);
      document.getElementById(listbox.getOptionId(70))!.click();

      expect(onChoose).toHaveBeenCalledWith(state.options[70], 70);
    });

    it('moves a page of visibleRows', () => {
      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });

      listbox.model.setActive(10);
      listbox.model.toNextPage();

      expect(listbox.model.getActive()).toBe(15);
    });

    it('draws only the first rows while the list is hidden, then windows once it is shown', () => {
      const { listbox } = listboxOf(manyOptions(1000), { visibleRows: 5 });
      const { element } = listbox;

      expect(element.children.length).toBe(10);
      expect(element.style.maxHeight).toBe('');
      expect((element.lastElementChild as HTMLElement).style.marginBottom).toBe('');

      layOut(100);
      listbox.render();

      expect(element.children.length).toBe(10);
      expect(element.style.maxHeight).toBe('100px');
      expect((element.lastElementChild as HTMLElement).style.marginBottom).toBe(`${990 * ROW_HEIGHT}px`);
    });

    it('keeps a short list drawn when a scroll event arrives after the list got short', () => {
      layOut(100);

      const { listbox, state } = listboxOf(manyOptions(100), { visibleRows: 5 });

      listbox.element.scrollTop = 1000;
      listbox.element.dispatchEvent(new Event('scroll'));
      state.options = state.options.slice(0, 3);
      listbox.render();
      // The browser clamps the scroll position of the shorter list and reports it.
      listbox.element.scrollTop = 0;
      listbox.element.dispatchEvent(new Event('scroll'));

      expect(drawnLabels(listbox.element)).toEqual(['o0', 'o1', 'o2']);
    });

    it('measures and windows on reveal() when it was shown without another render', () => {
      const all = manyOptions(2000);
      const getOptions = jest.fn(() => all);
      const { listbox } = listboxOf(all, { visibleRows: 5, getOptions });
      const { element } = listbox;

      getOptions.mockClear();

      // Still hidden: a scroll event must not draw every option, not even for a moment.
      const createElement = jest.spyOn(document, 'createElement');

      element.dispatchEvent(new Event('scroll'));

      expect(createElement.mock.calls.filter(([tagName]) => tagName === 'li').length).toBe(0);
      expect(element.children.length).toBe(10);

      // Shown now. An unmeasured list is as tall as its rows and cannot scroll, so the owner's
      // reveal() is the first moment it can be measured.
      layOut(100);
      listbox.reveal(22);

      // Row 22 ends at 460px; the 100px viewport then starts at 360px and shows rows 18 to 22.
      expect(element.style.maxHeight).toBe('100px');
      expect(element.scrollTop).toBe(360);
      expect(document.getElementById(listbox.getOptionId(22))?.textContent).toBe('o22');
      expect(element.children[0].textContent).toBe('o13');
      // The owner is not asked for the options again.
      expect(getOptions).not.toHaveBeenCalled();
    });

    it('keeps the current option drawn when a scroll moves the range away from it', () => {
      layOut(100);

      const { listbox, state, onChoose } = listboxOf(manyOptions(100), { visibleRows: 5 });
      const { element } = listbox;

      listbox.model.setActive(0);
      listbox.reveal(0);
      // The user scrolls to the bottom with the wheel: the owner is not told.
      element.scrollTop = 1900;
      element.dispatchEvent(new Event('scroll'));

      const current = document.getElementById(listbox.getOptionId(0)) as HTMLElement;
      const firstOfRange = element.children[1] as HTMLElement;

      // Rows 90 to 99 are the range; option 0 is drawn before them.
      expect(current.isConnected).toBe(true);
      expect(current).toBe(element.children[0]);
      expect(current.getAttribute('aria-selected')).toBe('true');
      expect(current.getAttribute('aria-posinset')).toBe('1');
      expect(firstOfRange.textContent).toBe('o90');
      expect(firstOfRange.id).toBe('ht-1-list-option-90');
      expect(firstOfRange.getAttribute('aria-posinset')).toBe('91');
      expect(element.children.length).toBe(11);
      // The scroll height stays that of 100 rows: nothing above option 0, rows 1 to 89 between
      // it and the range, nothing after row 99.
      expect(current.style.marginTop).toBe('');
      expect(firstOfRange.style.marginTop).toBe(`${89 * ROW_HEIGHT}px`);
      expect((element.lastElementChild as HTMLElement).style.marginBottom).toBe('');

      firstOfRange.click();
      current.click();

      expect(onChoose.mock.calls.map(call => call[1])).toEqual([90, 0]);
      expect(onChoose.mock.calls[1][0]).toBe(state.options[0]);
    });

    it('keeps the current option drawn after the range, with the space split around it', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });
      const { element } = listbox;

      // Without a reveal(): the option is drawn as soon as it becomes current.
      listbox.model.setActive(60);

      const current = document.getElementById(listbox.getOptionId(60)) as HTMLElement;

      // Rows 0 to 9 are the range; option 60 follows them.
      expect(current).toBe(element.lastElementChild);
      expect(current.getAttribute('aria-selected')).toBe('true');
      expect(current.style.marginTop).toBe(`${50 * ROW_HEIGHT}px`);
      expect(current.style.marginBottom).toBe(`${39 * ROW_HEIGHT}px`);
      expect((element.children[9] as HTMLElement).style.marginBottom).toBe('');

      listbox.model.clear();

      expect(document.getElementById(listbox.getOptionId(60))).toBeNull();
      expect((element.lastElementChild as HTMLElement).style.marginBottom).toBe(`${90 * ROW_HEIGHT}px`);
    });

    it('moves the extra option when the current option changes outside the range', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });

      listbox.model.setActive(60);
      listbox.model.setActive(80);

      expect(document.getElementById(listbox.getOptionId(60))).toBeNull();
      expect(document.getElementById(listbox.getOptionId(80))?.getAttribute('aria-selected')).toBe('true');
      expect(listbox.element.children.length).toBe(11);

      // Back inside the range: no extra option is left.
      listbox.model.setActive(3);

      expect(listbox.element.children.length).toBe(10);
      expect(document.getElementById(listbox.getOptionId(3))?.getAttribute('aria-selected')).toBe('true');
    });

    it('draws a full viewport of rows when it renders hidden with a row height it measured before', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });

      // The popup closes: the list measures nothing, and the owner renders it before it reopens.
      jest.restoreAllMocks();
      listbox.render();

      // `visibleRows` rows and the 5 after them, not the single row a viewport of 0 gives.
      expect(listbox.element.children.length).toBe(10);
      expect(listbox.element.style.maxHeight).toBe('100px');
    });

    it('measures the row in the units of the scroll position under a scaled ancestor', () => {
      // A popup at `transform: scale(0.5)`: the rectangle is halved, the layout height is not.
      jest.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ top: 0, height: ROW_HEIGHT / 2 } as DOMRect);
      jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(ROW_HEIGHT);
      jest.spyOn(HTMLUListElement.prototype, 'clientHeight', 'get').mockReturnValue(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5 });

      listbox.reveal(70);

      expect(listbox.element.style.maxHeight).toBe('100px');
      expect(listbox.element.scrollTop).toBe(1320);
    });

    it('keeps the fraction of a pixel of a row that is not scaled', () => {
      jest.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ top: 0, height: 20.4 } as DOMRect);
      jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20);
      jest.spyOn(HTMLUListElement.prototype, 'clientHeight', 'get').mockReturnValue(102);

      const { listbox } = listboxOf(manyOptions(1000), { visibleRows: 5 });

      expect(listbox.element.style.maxHeight).toBe('102px');
      expect((listbox.element.lastElementChild as HTMLElement).style.marginBottom).toBe(`${990 * 20.4}px`);
    });

    it('windows with ariaTags off and writes no set attributes', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(100), { visibleRows: 5, ariaTags: false });
      const first = listbox.element.children[0];

      expect(listbox.element.children.length).toBe(10);
      expect(first.hasAttribute('aria-setsize')).toBe(false);
      expect(first.hasAttribute('aria-posinset')).toBe(false);
      expect(first.id).toBe('ht-1-list-option-0');
    });

    it('drops the windowing when the list gets short enough', () => {
      layOut(100);

      const { listbox, state } = listboxOf(manyOptions(100), { visibleRows: 5 });

      state.options = state.options.slice(0, 3);
      listbox.render();

      expect(drawnLabels(listbox.element)).toEqual(['o0', 'o1', 'o2']);
      expect(listbox.element.style.maxHeight).toBe('');
      expect((listbox.element.lastElementChild as HTMLElement).style.marginBottom).toBe('');
      expect(listbox.element.children[0].hasAttribute('aria-setsize')).toBe(false);
    });
  });

  describe('reveal without windowing', () => {
    it('scrolls the list to an option below the viewport', () => {
      const { listbox } = listboxOf(manyOptions(4));
      const { element } = listbox;
      const li = element.children[3];

      Object.defineProperty(element, 'clientHeight', { value: 40 });
      element.getBoundingClientRect = () => ({ top: 0 } as DOMRect);
      li.getBoundingClientRect = () => ({ top: 60 - element.scrollTop, height: ROW_HEIGHT } as DOMRect);

      listbox.reveal(3);

      expect(element.scrollTop).toBe(40);
      expect(() => listbox.reveal(9)).not.toThrow();
    });
  });

  describe('destroy', () => {
    it('removes its listeners and its element', () => {
      const { listbox, eventManager, onChoose } = listboxOf([option('Red')]);
      const { element } = listbox;
      const li = element.children[0] as HTMLElement;
      const listeners = () => (eventManager.context?.eventListeners ?? []).filter(entry => entry.element === element);

      // The view's click, mouseover, and mouseleave; the windowing's scroll; the press guard.
      expect(listeners().length).toBe(5);

      listbox.destroy();
      li.click();

      expect(listeners().length).toBe(0);
      expect(element.isConnected).toBe(false);
      expect(onChoose).not.toHaveBeenCalled();
    });
  });
  describe('the text an option with emphasized matches gives assistive technology', () => {
    // The drawn content, hidden from assistive technology, and the copy of the label it reads instead.
    const parts = (li: Element) => ({
      drawn: li.querySelector(':scope > span.ht-listbox__label[aria-hidden="true"]')?.innerHTML ?? null,
      name: li.querySelector(':scope > span.ht-listbox__name')?.textContent ?? null,
      children: Array.from(li.children).map(child => child.className),
    });

    it('hides the drawn label and gives the whole label as one run of text, first', () => {
      const { listbox } = listboxOf([option('Alfa', { matches: [[2, 4]] }), option('Beta')]);
      const [alfa, beta] = Array.from(listbox.element.children);

      expect(parts(alfa)).toEqual({
        drawn: 'Al<strong class="ht-listbox__match">fa</strong>',
        name: 'Alfa',
        children: ['ht-listbox__name', 'ht-listbox__label'],
      });
      expect(beta.innerHTML).toBe('Beta');
    });

    it('keeps the copy one run of text when several ranges split the label', () => {
      const { listbox } = listboxOf([option('Handsontable', { matches: [[0, 4], [8, 12]] })]);
      const name = listbox.element.querySelector('.ht-listbox__name');

      expect(name?.childNodes.length).toBe(1);
      expect(name?.firstChild?.nodeType).toBe(Node.TEXT_NODE);
      expect(name?.textContent).toBe('Handsontable');
      expect(listbox.element.querySelectorAll('.ht-listbox__label strong.ht-listbox__match')).toHaveLength(2);
    });

    it('draws ranges that leave nothing to emphasize as plain text', () => {
      const { listbox } = listboxOf([option('Alfa', { matches: [[3, 3], [9, 12]] }), option('Alto', { matches: [] })]);

      expect(Array.from(listbox.element.children).map(li => li.innerHTML)).toEqual(['Alfa', 'Alto']);
    });

    it('drops the copy when a re-render draws the option without a match', () => {
      const { listbox, state } = listboxOf([option('Alfa', { matches: [[0, 2]] })]);
      const li = listbox.element.children[0];

      expect(parts(li).name).toBe('Alfa');

      state.options = [option('Alfa')];
      listbox.render();

      expect(listbox.element.children[0]).toBe(li);
      expect(li.innerHTML).toBe('Alfa');
    });

    it('keeps one copy and one drawn label when a re-render draws the option with other matches', () => {
      const { listbox, state } = listboxOf([option('Alfa'), option('Alto', { matches: [[0, 2]] })]);
      const [plain, matched] = Array.from(listbox.element.children);

      state.options = [option('Alfa', { matches: [[0, 2]] }), option('Alto', { matches: [[0, 3]] })];
      listbox.render();

      for (const [li, emphasized] of [[plain, 'Al'], [matched, 'Alt']] as const) {
        expect(Array.from(li.children, child => child.className)).toEqual(['ht-listbox__name', 'ht-listbox__label']);
        expect(li.querySelectorAll('.ht-listbox__name, .ht-listbox__label')).toHaveLength(2);
        expect(li.querySelector('.ht-listbox__match')!.textContent).toBe(emphasized);
      }

      expect(parts(plain).name).toBe('Alfa');
      expect(parts(matched).name).toBe('Alto');
    });

    it('draws the match as it is with ariaTags: false', () => {
      const { listbox } = listboxOf([option('Alfa', { matches: [[0, 2]] })], { ariaTags: false });

      expect(listbox.element.children[0].innerHTML).toBe('<strong class="ht-listbox__match">Al</strong>fa');
    });

    it('moves what an owner drew for an option with matches, and leaves a markup label as drawn', () => {
      const renderLabel = (li: HTMLLIElement, drawn: ListboxOption) => {
        if (drawn.matches) {
          const match = document.createElement('strong');

          match.className = 'ht-listbox__match';
          match.textContent = drawn.label.slice(0, 2);
          li.replaceChildren(match, drawn.label.slice(2));
        } else {
          // Stands in for markup an owner writes through `fastInnerHTML`.
          const bold = document.createElement('b');

          bold.textContent = 'Beta';
          li.replaceChildren(bold);
        }
      };
      const { listbox } = listboxOf([option('Alfa', { matches: [[0, 2]] }), option('<b>Beta</b>')], { renderLabel });
      const [alfa, beta] = Array.from(listbox.element.children);

      expect(parts(alfa)).toEqual({
        drawn: '<strong class="ht-listbox__match">Al</strong>fa',
        name: 'Alfa',
        children: ['ht-listbox__name', 'ht-listbox__label'],
      });
      expect(beta.innerHTML).toBe('<b>Beta</b>');
    });
  });

  describe('an owner that draws the labels itself', () => {
    it('hands every option element to `renderLabel` and draws no label of its own', () => {
      const renderLabel = jest.fn((li: HTMLLIElement, drawn: ListboxOption) => {
        const mark = document.createElement('em');

        mark.textContent = drawn.label.toUpperCase();
        li.replaceChildren(mark);
      });
      const { listbox } = listboxOf([option('Red', { matches: [[0, 1]] }), option('Green')], { renderLabel });

      // An option with matches keeps what the owner drew in its drawn label.
      expect(Array.from(listbox.element.children).map(li => (li.querySelector('.ht-listbox__label') ?? li).innerHTML))
        .toEqual(['<em>RED</em>', '<em>GREEN</em>']);
      expect(listbox.element.querySelector('.ht-listbox__match')).toBe(null);
      expect(listbox.element.children[0].getAttribute('role')).toBe('option');
      expect(listbox.element.children[0].classList.contains('ht-listbox__option')).toBe(true);
    });

    it('draws a replaced option again', () => {
      const renderLabel = (li: HTMLLIElement, drawn: ListboxOption) => {
        li.textContent = `[${drawn.label}]`;
      };
      const { listbox, state } = listboxOf([option('Red')], { renderLabel });

      state.options = [{ key: 'Red', label: 'Crimson' }];
      listbox.render();

      expect(drawnLabels(listbox.element)).toEqual(['[Crimson]']);
    });
  });

  describe('a number of visible rows the owner changes', () => {
    it('reads the function on every render and sizes the list to its answer', () => {
      layOut(100);

      let rows = 5;
      const { listbox } = listboxOf(manyOptions(50), { visibleRows: () => rows });

      listbox.render();

      expect(listbox.element.style.maxHeight).toBe(`${5 * ROW_HEIGHT}px`);

      rows = 3;
      listbox.render();

      expect(listbox.element.style.maxHeight).toBe(`${3 * ROW_HEIGHT}px`);
    });

    it('stops windowing when the answer covers every option', () => {
      layOut(100);

      let rows = 5;
      const { listbox } = listboxOf(manyOptions(8), { visibleRows: () => rows });

      listbox.render();

      expect(listbox.element.children[0].hasAttribute('aria-setsize')).toBe(true);

      rows = 8;
      listbox.render();

      expect(listbox.element.style.maxHeight).toBe('');
      expect(listbox.element.children.length).toBe(8);
      expect(listbox.element.children[0].hasAttribute('aria-setsize')).toBe(false);
    });

    it('draws every option for an answer of `undefined`', () => {
      layOut(100);

      const { listbox } = listboxOf(manyOptions(30), { visibleRows: () => undefined });

      expect(listbox.element.children.length).toBe(30);
    });
  });
});
