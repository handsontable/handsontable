import { getFixedContainingBlockRect } from '../../../../helpers/dom/element';
import { localeLowerCase } from '../../../../helpers/string';
import { createButton } from '../../../../utils/ui/controls/button';
import { createCheckbox } from '../../../../utils/ui/controls/checkbox';
import { createSearchInput } from '../../../../utils/ui/controls/textInput';
import { createPopup } from '../../../../utils/ui/popup/popup';
import type { PopupPlacementProfile } from '../../../../utils/ui/popup/types';
import type { ValueListItem } from '../../../../utils/ui/valueList/types';
import { createValueList } from '../../../../utils/ui/valueList/valueList';
import type { PivotUiContext } from '../context';
import { fieldLabel } from './labels';

const BLOCK = 'ht-pivot-value-filter';

/**
 * The name of the popup's focus scope, unique in one grid: one value filter is open at a time.
 */
const POPUP_ID = 'pivot-value-filter';

/**
 * The shortcuts context that is active while the popup holds the keyboard.
 */
const SHORTCUTS_CONTEXT = 'pivotValueFilter';

/**
 * A checklist gets a search box above it from this many values.
 */
const SEARCH_FROM = 9;

/**
 * The height the list never passes, in pixels. `_pivot-controls.scss` holds the same value: the
 * value list reads it while the popup is not shown yet.
 */
const LIST_HEIGHT = 200;

/**
 * Options of `openFieldFilter` and `openValueFilter`.
 */
export interface ValueFilterOptions {
  /**
   * Gives the focus back when the popup closes, in place of the element that opened it (which a
   * re-render on a filter change may have replaced). It does not run after a press outside the
   * popup: that press decides where the focus goes.
   */
  restoreFocus?: () => void;
}

/**
 * The open value filter of each context: at most one per grid.
 */
const openFilters = new WeakMap<PivotUiContext, { close(): void }>();

/**
 * The box of a popup, an anchor, or the area the popup has to stay inside, in viewport coordinates.
 */
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Computes where the value filter goes: under the anchor, its inline-start edge on the anchor's
 * (the right edges in a right-to-left grid), above the anchor when there is no room below, and
 * always inside `area`.
 *
 * @param {Box} anchor The anchor's box.
 * @param {{ width: number, height: number }} size The popup's size.
 * @param {Box} area The box the popup has to stay inside.
 * @param {boolean} isRtl Whether the grid is right-to-left.
 * @returns {{ left: number, top: number }} The popup's corner, in the coordinates of the boxes.
 */
export function computeValueFilterPosition(
  anchor: Box, size: { width: number; height: number }, area: Box, isRtl: boolean
): { left: number; top: number } {
  const wanted = isRtl ? anchor.left + anchor.width - size.width : anchor.left;
  const left = Math.max(area.left, Math.min(wanted, area.left + area.width - size.width));
  const bottom = anchor.top + anchor.height;
  const fitsBelow = bottom + size.height <= area.top + area.height;
  const top = fitsBelow ? bottom : Math.max(area.top, anchor.top - size.height);

  return { left, top };
}

/**
 * The placement of the value filter: a `fixed` popup under its anchor. The coordinates are written
 * against the box a fixed element is laid out in, which is not the viewport under a transformed
 * ancestor.
 */
const PLACEMENT: PopupPlacementProfile = {
  position: 'fixed',
  /**
   * Places the popup against its anchor.
   *
   * @param {object} context What the popup hands over.
   */
  place({ hot, element, anchor }) {
    const block = getFixedContainingBlockRect(element);
    const anchorRect = 'getBoundingClientRect' in anchor ? anchor.getBoundingClientRect() : anchor;
    const size = element.getBoundingClientRect();
    const { left, top } = computeValueFilterPosition(anchorRect, size, block, hot.isRtl());

    element.style.left = `${left - block.left}px`;
    element.style.top = `${top - block.top}px`;
  },
};

/**
 * Opens the filter of `field` at `anchor`: the value checklist (`openValueFilter`) for a field of a
 * grouped date (Years, Quarters, a grouped Order date), whose filter is a list of unit labels that
 * the Filters menu cannot show; the Filters menu (`controller.openFilter`) for any other field.
 * Every UI opens filters through it.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {string} field The field key.
 * @param {HTMLElement} anchor The element the filter opens at.
 * @param {ValueFilterOptions} [options] The options.
 */
export function openFieldFilter(
  ctx: PivotUiContext, field: string, anchor: HTMLElement, options: ValueFilterOptions = {}
): void {
  const { controller } = ctx;

  if (controller.getFields().find(descriptor => descriptor.key === field)?.group) {
    openValueFilter(ctx, field, anchor, options);
  } else {
    controller.openFilter(field, anchor);
  }
}

/**
 * Tells whether the value filter popup of this context is open.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @returns {boolean}
 */
export function isValueFilterOpen(ctx: PivotUiContext): boolean {
  return openFilters.has(ctx);
}

/**
 * Closes the open value filter popup of this context without applying it. The host calls it before
 * it goes away.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 */
export function closeValueFilter(ctx: PivotUiContext): void {
  openFilters.get(ctx)?.close();
}

/**
 * Opens a popup at `anchor` that lists the labels of `field` (`getFieldValues`) as checkboxes, with
 * Select all, Cancel, and OK, and applies the checked labels through `setFieldFilter` (every label
 * checked: no filter). From 9 values it has a search box.
 *
 * Keyboard: the arrows, Home, End, Page Up, and Page Down move between the values; Space and Enter
 * check one; ArrowUp on the first value goes to Select all, and ArrowDown comes back; Enter on
 * Select all or in the search box is OK; Escape is Cancel. A press outside cancels. One popup at a
 * time per grid.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {string} field The field key.
 * @param {HTMLElement} anchor The element the popup opens under.
 * @param {ValueFilterOptions} [options] The options.
 */
export function openValueFilter(
  ctx: PivotUiContext, field: string, anchor: HTMLElement, options: ValueFilterOptions = {}
): void {
  closeValueFilter(ctx);

  const { hot, controller, labels, eventManager } = ctx;
  const { rootDocument, ariaTags } = ctx.ui;
  const name = fieldLabel(field, controller.getFields());
  const filter = controller.getFieldFilter(field);
  const kept = filter?.kind === 'values' ? new Set(filter.keep) : null;
  const items: ValueListItem[] = controller.getFieldValues(field).values.map(value => ({
    value, visualValue: value, checked: kept === null || kept.has(value),
  }));
  let shown = items;
  const content = rootDocument.createElement('div');
  const actions = rootDocument.createElement('div');
  const all = createCheckbox({ ...ctx.ui, label: labels.selectAll, className: `${BLOCK}__all` });
  const cancel = createButton({ ...ctx.ui, label: labels.cancel, className: `${BLOCK}__cancel` });
  const ok = createButton({ ...ctx.ui, label: labels.ok, variant: 'primary', className: `${BLOCK}__ok` });
  const search = items.length >= SEARCH_FROM ? createSearchInput({
    ...ctx.ui,
    id: ctx.createId('value-filter-search'),
    label: labels.searchIn(name),
    hideLabel: true,
    placeholder: labels.search,
    className: `${BLOCK}__search`,
  }) : null;
  const removeListeners: (() => void)[] = [];

  const sync = (): void => {
    const checked = items.filter(item => item.checked).length;

    all.setChecked(checked === items.length || (checked > 0 && 'mixed'));
    ok.setDisabled(checked === 0);
  };

  const list = createValueList({
    ...ctx.ui,
    className: `${BLOCK}__list`,
    getItems: () => shown,
    viewportHeight: LIST_HEIGHT,
    onToggle: sync,
    onLeaveUp: () => all.focus(),
    onEscape: () => popup.close('escape'),
  });

  const focusFirst = (): void => {
    if (!list.focusItem(0)) {
      all.focus();
    }
  };

  const popup = createPopup({
    ...ctx.ui,
    hot,
    id: POPUP_ID,
    className: BLOCK,
    content,
    getAnchor: () => anchor,
    profile: PLACEMENT,
    focus: {
      shortcutsContextName: SHORTCUTS_CONTEXT,
      focusOnOpen: focusFirst,
      returnFocus: options.restoreFocus ? () => options.restoreFocus?.() : 'opener',
    },
    onClose: () => {
      if (openFilters.get(ctx) === handle) {
        openFilters.delete(ctx);
      }

      removeListeners.forEach(remove => remove());
      [all, cancel, ok, search, list].forEach(part => part?.destroy());
      popup.destroy();
    },
  });
  const handle = { close: () => popup.close('api') };

  const apply = (): void => {
    const keep = items.filter(item => item.checked).map(item => item.value as string);

    if (keep.length === 0) {
      return;
    }

    // The filter change may re-render the host, which replaces the anchor: the popup counts as
    // closed by then, and the focus goes back after the new elements exist.
    openFilters.delete(ctx);
    controller.setFieldFilter(field, keep.length === items.length ? null : keep);
    popup.close('command');
  };

  const onKey = (keys: Record<string, () => void>) => (event: Event): void => {
    const action = keys[(event as KeyboardEvent).key];

    if (action) {
      event.preventDefault();
      event.stopPropagation();
      action();
    }
  };

  content.className = `${BLOCK}__content`;
  actions.className = `${BLOCK}__actions`;
  actions.append(cancel.element, ok.element);
  content.append(...(search ? [search.element] : []), all.element, list.element, actions);

  if (ariaTags) {
    popup.element.setAttribute('role', 'dialog');
  }

  popup.element.setAttribute('aria-label', labels.filterOf(name));
  ok.onActivate(apply);
  cancel.onActivate(() => popup.close('command'));
  removeListeners.push(
    eventManager.addEventListener(all.control, 'change', () => {
      const checked = all.getChecked() === true;

      shown.forEach((item) => {
        item.checked = checked;
      });
      list.render();
      sync();
    }),
    eventManager.addEventListener(all.control, 'keydown', onKey({
      ArrowDown: () => list.focusItem(0),
      Enter: apply,
    })),
  );

  if (search) {
    removeListeners.push(
      eventManager.addEventListener(search.control, 'input', () => {
        const query = localeLowerCase(search.getValue().trim());

        shown = items.filter(item => localeLowerCase(item.value as string).includes(query));
        list.render();
      }),
      eventManager.addEventListener(search.control, 'keydown', onKey({
        ArrowDown: () => all.focus(),
        Enter: apply,
      })),
    );
  }

  list.render();
  sync();
  openFilters.set(ctx, handle);
  popup.open();

  // Opened from a menu item: the menu gives the focus back to its own opener as it closes, after
  // this.
  hot._registerTimeout(() => {
    if (popup.isOpened() && !popup.element.contains(rootDocument.activeElement)) {
      focusFirst();
    }
  }, 0);
}
