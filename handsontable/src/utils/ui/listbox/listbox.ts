import { createActiveItemModel } from '../list/activeItem';
import { createListView } from '../list/listView';
import { createWindowing } from '../list/windowing';
import type { WindowingRange } from '../list/types';
import type { Listbox, ListboxOption, ListboxOptions } from './types';

const BLOCK = 'ht-listbox';
const OPTION_CLASS = `${BLOCK}__option`;
const MATCH_CLASS = `${BLOCK}__match`;
const ACTIVE_ATTRIBUTE = 'data-ht-active';
const DISABLED_ATTRIBUTE = 'data-ht-disabled';
/**
 * The number of options a Page Up or a Page Down moves in a list without `visibleRows`.
 */
const DEFAULT_PAGE_SIZE = 10;
/**
 * The number of options drawn past `visibleRows` while the row height is not known yet.
 */
const UNMEASURED_EXTRA_ROWS = 5;

/**
 * Writes a length in pixels as an inline style, or removes the property for `0`.
 *
 * @param {HTMLElement} element The element.
 * @param {string} property The CSS property.
 * @param {number} pixels The length.
 */
function setLength(element: HTMLElement, property: string, pixels: number): void {
  if (pixels > 0) {
    element.style.setProperty(property, `${pixels}px`);
  } else {
    element.style.removeProperty(property);
  }
}

/**
 * Returns the ranges of a label to emphasize, in order, inside the label, and without overlaps.
 *
 * @param {ListboxOption} option The option.
 * @returns {Array<[number, number]>}
 */
function getUsableMatches(option: ListboxOption): [number, number][] {
  const usable: [number, number][] = [];
  let end = 0;

  [...option.matches ?? []].sort((a, b) => a[0] - b[0]).forEach(([from, to]) => {
    const start = Math.max(from, end);
    const stop = Math.min(to, option.label.length);

    if (start < stop) {
      usable.push([start, stop]);
      end = stop;
    }
  });

  return usable;
}

/**
 * Creates a list of options: `ul role="listbox"` with `li role="option"`, drawn by the list view,
 * with the active item model for the current option.
 *
 * The listbox never takes the focus: its options are not focusable, and a press on the list is
 * kept from moving the focus off the owner. The owner moves `model` from its shortcuts, calls
 * `reveal()`, and then points `aria-activedescendant` at `getOptionId()`.
 *
 * With `visibleRows` a list longer than that scrolls and is windowed. The row height is measured
 * from the first drawn option, so `render()` has to run again once a hidden list is shown: until
 * the height is known only the first rows are drawn.
 *
 * @param {ListboxOptions} options The listbox options.
 * @returns {Listbox}
 */
export function createListbox(options: ListboxOptions): Listbox {
  const {
    rootDocument, eventManager, ariaTags, iconHost, id, label, getOptions, visibleRows, onChoose,
  } = options;
  let all: ListboxOption[] = [];
  let range: WindowingRange = { first: 0, last: -1 };
  let rowHeight = 0;
  let isRendering = false;

  const isWindowed = () => visibleRows !== undefined && all.length > visibleRows;
  const getOptionId = (index: number) => `${id}-option-${index}`;

  const choose = (index: number) => {
    const option = all[index];

    if (option && !option.disabled) {
      onChoose(option, index);
    }
  };

  const view = createListView<ListboxOption>({
    rootDocument,
    eventManager,
    ariaTags,
    iconHost,
    role: 'listbox',
    className: BLOCK,
    getItems: () => all.slice(range.first, range.last + 1),
    getSetSize: () => (isWindowed() ? all.length : null),
    getPositionInSet: index => range.first + index + 1,
    renderItem: (li, option) => {
      const nodes: Node[] = [];
      let end = 0;

      getUsableMatches(option).forEach(([from, to]) => {
        const match = rootDocument.createElement('strong');

        match.className = MATCH_CLASS;
        match.textContent = option.label.slice(from, to);
        nodes.push(rootDocument.createTextNode(option.label.slice(end, from)), match);
        end = to;
      });
      nodes.push(rootDocument.createTextNode(option.label.slice(end)));

      li.classList.add(OPTION_CLASS);
      li.replaceChildren(...nodes.filter(node => node.textContent !== ''));
      li.toggleAttribute(DISABLED_ATTRIBUTE, option.disabled === true);

      if (ariaTags) {
        li.setAttribute('role', 'option');

        if (option.disabled) {
          li.setAttribute('aria-disabled', 'true');
        } else {
          li.removeAttribute('aria-disabled');
        }
      }
    },
    onActivate: index => choose(range.first + index),
  });
  const { element } = view;

  element.id = id;
  // The name stays with `ariaTags` off: the list has no visible text of its own.
  element.setAttribute('aria-label', label);

  /**
   * Writes the current-option state on a drawn option, or clears it.
   *
   * @param {number} index The index of the option in the whole list.
   * @param {boolean} isActive Whether the option is the current one.
   */
  const markActive = (index: number, isActive: boolean) => {
    const li = index >= range.first && index <= range.last ? view.getItemElement(index - range.first) : null;

    if (!li) {
      return;
    }

    li.toggleAttribute(ACTIVE_ATTRIBUTE, isActive);

    if (ariaTags) {
      li.setAttribute('aria-selected', String(isActive));
    }
  };

  const model = createActiveItemModel({
    getCount: () => all.length,
    // A disabled option stays reachable: it says it is disabled, and it cannot be chosen.
    isReachable: () => true,
    getPageSize: () => visibleRows ?? DEFAULT_PAGE_SIZE,
    onChange: (index, previous) => {
      markActive(previous, false);
      markActive(index, true);
    },
  });

  /**
   * Draws the options of a range and writes what depends on an option's place in the whole list:
   * its id, its current-option state, and the space that stands for the rows not drawn.
   *
   * That space is a margin on the first and the last drawn option, which keeps the scroll height
   * of the whole list. It cannot be padding on the list: padding adds to the height of a scroll
   * container's own box, so the list would grow as tall as the rows it leaves out.
   *
   * @param {WindowingRange} next The range to draw.
   */
  const draw = (next: WindowingRange) => {
    const isSpaced = isWindowed() && rowHeight > 0;

    range = next;
    view.render();

    for (let index = range.first; index <= range.last; index += 1) {
      const li = view.getItemElement(index - range.first);

      if (li) {
        const before = isSpaced && index === range.first ? range.first * rowHeight : 0;
        const after = isSpaced && index === range.last ? (all.length - 1 - range.last) * rowHeight : 0;

        li.id = getOptionId(index);
        setLength(li, 'margin-top', before);
        setLength(li, 'margin-bottom', after);
        markActive(index, index === model.getActive());
      }
    }
  };

  const windowing = createWindowing({
    eventManager,
    scroller: element,
    getCount: () => (isWindowed() ? all.length : 0),
    getRowHeight: () => rowHeight,
    // A list that is not shown yet measures 0 and is going to be `visibleRows` tall.
    getViewportHeight: () => element.clientHeight || visibleRows! * rowHeight,
    onRangeChange: (next) => {
      // Only a measured, windowed list follows the scroll. Without the check a scroll event that
      // arrives after the list got short draws the windowing's empty range, and one that arrives
      // before the row height is known draws every option.
      if (!isRendering && isWindowed() && rowHeight > 0) {
        draw(next);
      }
    },
  });

  // A press on a list option would move the focus to the document body, and the owner would lose it.
  const removePressListener = eventManager.addEventListener(element, 'mousedown', (event: Event) => {
    event.preventDefault();
  });

  /**
   * Reads the row height from the first drawn option, in the units of `scrollTop`. A hidden list
   * measures 0 and keeps the height it had.
   *
   * The rectangle keeps the fraction of a pixel that `offsetHeight` rounds away, and that fraction
   * adds up over thousands of rows. But a rectangle is scaled by an ancestor's `transform` or
   * `zoom` (a popup that opens with a scale animation), while `scrollTop` is not, so when the two
   * differ by a pixel or more the layout height is the one to use.
   */
  const measureRowHeight = () => {
    const li = view.getItemElement(0);
    const rectHeight = li?.getBoundingClientRect().height ?? 0;
    const layoutHeight = li?.offsetHeight ?? 0;
    const height = Math.abs(rectHeight - layoutHeight) < 1 ? rectHeight : layoutHeight;

    if (height > 0) {
      rowHeight = height;
    }
  };

  /**
   * Draws the options it holds: all of them, or the range the windowing gives once the row height
   * is known.
   */
  const layOut = () => {
    if (!isWindowed()) {
      setLength(element, 'max-height', 0);
      draw({ first: 0, last: all.length - 1 });

      return;
    }

    if (rowHeight <= 0) {
      draw({ first: 0, last: Math.min(all.length, visibleRows! + UNMEASURED_EXTRA_ROWS) - 1 });
    }

    measureRowHeight();

    if (rowHeight <= 0) {
      return;
    }

    setLength(element, 'max-height', visibleRows! * rowHeight);
    // The windowing reports a changed range through `onRangeChange`; this draw covers it.
    isRendering = true;
    windowing.refresh();
    isRendering = false;
    draw(windowing.getRange());
  };

  const render = () => {
    all = getOptions();
    layOut();
  };

  // A list rendered while hidden and shown without another `render()` has no row height yet. Its
  // first scroll is the first moment it can be measured. The options are not read again: the owner
  // may compute them, and scroll events come in bursts.
  const removeScrollListener = eventManager.addEventListener(element, 'scroll', () => {
    if (isWindowed() && rowHeight <= 0) {
      layOut();
    }
  });

  return {
    element,
    model,
    render,
    choose,
    getOptionId,
    reveal: (index) => {
      if (isWindowed() && rowHeight > 0) {
        windowing.reveal(index);
      } else if (index >= range.first && index <= range.last) {
        view.scrollIntoView(index - range.first);
      }
    },
    destroy: () => {
      windowing.destroy();
      removeScrollListener();
      removePressListener();
      view.destroy();
      all = [];
    },
  };
}
