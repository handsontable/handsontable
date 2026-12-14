import { createActiveItemModel } from '../list/activeItem';
import { createListView } from '../list/listView';
import { createWindowing } from '../list/windowing';
import type { WindowingRange } from '../list/types';
import type { Listbox, ListboxOption, ListboxOptions } from './types';

const BLOCK = 'ht-listbox';
const OPTION_CLASS = `${BLOCK}__option`;
const SEPARATED_CLASS = `${OPTION_CLASS}--separated`;
const MATCH_CLASS = `${BLOCK}__match`;
const LABEL_CLASS = `${BLOCK}__label`;
const NAME_CLASS = `${BLOCK}__name`;
const ACTIVE_ATTRIBUTE = 'data-ht-active';
const SELECTED_ATTRIBUTE = 'data-ht-selected';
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
 * from the first drawn option, so a list rendered while hidden draws its first rows only, until
 * `render()` or `reveal()` runs with the list shown.
 *
 * @param {ListboxOptions} options The listbox options.
 * @returns {Listbox}
 */
export function createListbox(options: ListboxOptions): Listbox {
  const {
    rootDocument, eventManager, ariaTags, iconHost, id, label, getOptions, onChoose, isSelected, renderLabel,
  } = options;
  // The number of rows shown before the list scrolls, read at each layout: an owner may give a
  // function. Between two layouts the list keeps the answer it was laid out with.
  let visibleRows = typeof options.visibleRows === 'function' ? options.visibleRows() : options.visibleRows;
  let all: ListboxOption[] = [];
  let range: WindowingRange = { first: 0, last: -1 };
  // The current option when it lies outside the drawn range, or `-1`. It is drawn all the same,
  // before or after the range, so the owner's `aria-activedescendant` always names an element.
  let extra = -1;
  let rowHeight = 0;
  let isRendering = false;

  const isWindowed = () => visibleRows !== undefined && all.length > visibleRows;
  const getOptionId = (index: number) => `${id}-option-${index}`;
  const isOutsideRange = (index: number) =>
    index >= 0 && index < all.length && range.last >= range.first && (index < range.first || index > range.last);
  const countDrawn = () => range.last - range.first + 1 + (extra === -1 ? 0 : 1);

  /**
   * Returns the index, in the whole list, of the option drawn at a position of the list element.
   *
   * @param {number} position The position among the drawn options.
   * @returns {number}
   */
  const toIndex = (position: number): number => {
    if (extra !== -1 && extra < range.first) {
      return position === 0 ? extra : range.first + position - 1;
    }

    return extra !== -1 && position === range.last - range.first + 1 ? extra : range.first + position;
  };

  /**
   * Returns the position, among the drawn options, of an option of the whole list, or `-1` when it
   * is not drawn.
   *
   * @param {number} index The index in the whole list.
   * @returns {number}
   */
  const toPosition = (index: number): number => {
    if (index === extra) {
      return extra < range.first ? 0 : range.last - range.first + 1;
    }

    if (index < range.first || index > range.last) {
      return -1;
    }

    return index - range.first + (extra !== -1 && extra < range.first ? 1 : 0);
  };

  /**
   * Draws an option's label as text, with its `matches` emphasized.
   *
   * @param {HTMLLIElement} li The option's element.
   * @param {ListboxOption} option The option.
   * @param {Array<[number, number]>} matches The option's usable matches (`getUsableMatches()`).
   */
  const drawLabel = (li: HTMLLIElement, option: ListboxOption, matches: [number, number][]) => {
    const nodes: Node[] = [];
    let end = 0;

    matches.forEach(([from, to]) => {
      const match = rootDocument.createElement('strong');

      match.className = MATCH_CLASS;
      match.textContent = option.label.slice(from, to);
      nodes.push(rootDocument.createTextNode(option.label.slice(end, from)), match);
      end = to;
    });
    nodes.push(rootDocument.createTextNode(option.label.slice(end)));

    li.replaceChildren(...nodes.filter(node => node.textContent !== ''));
  };

  /**
   * Gives assistive technology an option's label as one run of text. VoiceOver with Chromium reads an option's
   * content as runs, one per inline element, so a label split by an emphasized match was read as `Al strong fa`.
   * The drawn content moves into an element hidden from assistive technology, and a visually hidden copy of the
   * label takes its place in the accessibility tree.
   *
   * @param {HTMLLIElement} li The option's element, with its label drawn.
   * @param {ListboxOption} option The option.
   */
  const exposeLabelAsOneRun = (li: HTMLLIElement, option: ListboxOption) => {
    const drawn = rootDocument.createElement('span');
    const name = rootDocument.createElement('span');

    drawn.className = LABEL_CLASS;
    drawn.setAttribute('aria-hidden', 'true');
    drawn.append(...Array.from(li.childNodes));
    name.className = NAME_CLASS;
    name.textContent = option.label;
    // The copy comes first, so it is read before the drawn label in the DOM order.
    li.replaceChildren(name, drawn);
  };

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
    getItems: () => {
      const drawn = all.slice(range.first, range.last + 1);

      if (extra !== -1) {
        drawn.splice(extra < range.first ? 0 : drawn.length, 0, all[extra]);
      }

      return drawn;
    },
    getSetSize: () => (isWindowed() ? all.length : null),
    getPositionInSet: position => toIndex(position) + 1,
    renderItem: (li, option) => {
      const usableMatches = getUsableMatches(option);

      li.classList.add(OPTION_CLASS);

      if (renderLabel) {
        renderLabel(li, option);
      } else {
        drawLabel(li, option, usableMatches);
      }

      if (ariaTags && usableMatches.length > 0) {
        exposeLabelAsOneRun(li, option);
      }

      li.classList.toggle(SEPARATED_CLASS, option.separated === true);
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
    onActivate: position => choose(toIndex(position)),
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
    // No option: the model reports `-1` as the previous index of its first move. Without the
    // check that index resolved to a drawn option, whose chosen mark was then cleared.
    const position = index < 0 ? -1 : toPosition(index);
    const li = position === -1 ? null : view.getItemElement(position);

    if (!li) {
      return;
    }

    li.toggleAttribute(ACTIVE_ATTRIBUTE, isActive);

    // With a chosen value of its own, the list marks that one as selected: the current option
    // moves with every arrow press, and "selected" must not move with it.
    const isChosen = isSelected ? isSelected(all[index], index) : isActive;

    if (isSelected) {
      li.toggleAttribute(SELECTED_ATTRIBUTE, isChosen);
    }

    if (ariaTags) {
      li.setAttribute('aria-selected', String(isChosen));
    }
  };

  const model = createActiveItemModel({
    getCount: () => all.length,
    // A disabled option stays reachable: it says it is disabled, and it cannot be chosen.
    isReachable: () => true,
    getPageSize: () => visibleRows ?? DEFAULT_PAGE_SIZE,
    onChange: (index, previous) => {
      // The set of drawn options changes when the current option enters or leaves the part that
      // is outside the range.
      if (isOutsideRange(index) || isOutsideRange(previous)) {
        draw(range);

        return;
      }

      markActive(previous, false);
      markActive(index, true);
    },
  });

  /**
   * Draws the options of a range, and the current option when the range leaves it out, and writes
   * what depends on an option's place in the whole list: its id, its current-option state, and the
   * space that stands for the rows not drawn.
   *
   * The current option stays drawn because the owner's `aria-activedescendant` names its id: a
   * wheel or a scrollbar moves the range without telling the owner, and the reference must not be
   * left pointing at an element that is gone.
   *
   * The space is a margin: above each drawn option for the rows left out before it, and below the
   * last one for the rows after it, which keeps the scroll height of the whole list. It cannot be
   * padding on the list: padding adds to the height of a scroll container's own box, so the list
   * would grow as tall as the rows it leaves out.
   *
   * @param {WindowingRange} next The range to draw.
   */
  const draw = (next: WindowingRange) => {
    const isSpaced = isWindowed() && rowHeight > 0;

    range = next;
    extra = isOutsideRange(model.getActive()) ? model.getActive() : -1;
    view.render();

    for (let position = 0, previous = -1; position < countDrawn(); position += 1) {
      const index = toIndex(position);
      const li = view.getItemElement(position);

      if (li) {
        const isLast = position === countDrawn() - 1;

        li.id = getOptionId(index);
        setLength(li, 'margin-top', isSpaced ? (index - previous - 1) * rowHeight : 0);
        setLength(li, 'margin-bottom', isSpaced && isLast ? (all.length - 1 - index) * rowHeight : 0);
        markActive(index, index === model.getActive());
      }

      previous = index;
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
    if (typeof options.visibleRows === 'function') {
      visibleRows = options.visibleRows();
    }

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

  return {
    element,
    model,
    render,
    choose,
    getOptionId,
    reveal: (index) => {
      // A list rendered while hidden and shown without another `render()` has no row height yet.
      // It cannot scroll before it is measured, so this call is the first moment it can be. The
      // options are not read again.
      if (isWindowed() && rowHeight <= 0) {
        layOut();
      }

      if (isWindowed() && rowHeight > 0) {
        windowing.reveal(index);
      } else if (toPosition(index) !== -1) {
        view.scrollIntoView(toPosition(index));
      }
    },
    destroy: () => {
      windowing.destroy();
      removePressListener();
      view.destroy();
      all = [];
    },
  };
}
