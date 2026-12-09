import { togglePivotView } from '../common/toggleView';
import { getDeepActiveElement } from '../../../../helpers/dom/element';
import type { PivotConfig } from '../../engine';
import { sameConfig } from '../../engine';
import {
  dropInto, droppedAt, leavingPills, removeChip, sourceField, swapAxes, swapAxesBlock,
} from '../common/actions';
import type { AxisZone, ChipRef, ConfigZone, Zone } from '../common/actions';
import { applyChange, resetLayout } from '../common/applyChange';
import { playSwapTurn } from '../common/controls';
import { describeChange } from '../common/announceChange';
import { fieldLabel, valueChipLabels } from '../common/labels';
import { openPivotMenu } from '../common/menu';
import {
  aggregationItems, axisAddItems, filterAddItems, moveSubmenu, separator, valueAddItems,
} from '../common/menus';
import type { MenuContext, PivotMenuItem } from '../common/menus';
import { groupByItems, moreItems, subtotalItems } from '../common/totalsMenus';
import { openFieldFilter } from '../common/valueFilter';
import type { PivotUiContext } from '../context';
import { flashPill, pillAt } from '../drag/dragFeedback';
import { flipByKey } from '../drag/flip';
import type { FieldsUi, FieldsUiState } from '../fieldsUi';
import { ChipDrag } from './chipDrag';
import { movedFocusId } from './moveFocus';
import { renderToolbar } from './view';
import type { ToolbarHandlers } from './view';

/**
 * The key of the bar in the `top` layout slot.
 */
const SLOT_KEY = 'pivot';
const ROOT_CLASS = 'handsontable ht-pivot-toolbar';

/**
 * Builds the selector of the control with a focus id.
 *
 * @param {string} id The `data-focus-id` value.
 * @returns {string}
 */
function focusSelector(id: string): string {
  return `[data-focus-id="${id.replace(/["\\]/g, '\\$&')}"]`;
}

/**
 * Returns the field key of an axis chip, the key its slide is matched by when the axes swap.
 *
 * @param {HTMLElement} el A `[data-chip]` pill.
 * @returns {string|undefined}
 */
function axisKey(el: HTMLElement): string | undefined {
  const chip = el.dataset.chip ?? '';
  const at = chip.indexOf(':');
  const zone = chip.slice(0, at);

  return zone === 'rows' || zone === 'columns' ? chip.slice(at + 1) : undefined;
}

/**
 * The zone bar: the fields UI in the `top` layout slot of the source grid. One bar serves the source
 * rows and the pivot view, because the slots stay while the view takes the place of the table area.
 * It talks to the pivot through the controller only, and every change goes through `applyChange`, so
 * the first change while the pivot is off turns it on.
 */
class Toolbar implements FieldsUi {
  /**
   * The context of the fields UI.
   */
  #ctx: PivotUiContext;
  /**
   * The bar.
   */
  #root: HTMLElement;
  /**
   * The drag of the Rows, Columns, and Values chips.
   */
  #drag: ChipDrag;
  /**
   * Destroys the controls of the last render.
   */
  #disposeRender: (() => void) | null = null;
  /**
   * The control that opened the filter menu of the source grid, until the menu closes.
   */
  #filterAnchor: { id: string; el: HTMLElement } | null = null;
  /**
   * `true` once the user picked "Start from scratch": the usual empty bar shows for the rest of this
   * mount.
   */
  #startedFromScratch = false;
  /**
   * `true` once the bar is destroyed.
   */
  #destroyed = false;

  /**
   * @param {PivotUiContext} ctx The context of the fields UI.
   */
  constructor(ctx: PivotUiContext) {
    const { hot, controller } = ctx;

    this.#ctx = ctx;
    this.#root = hot.rootDocument.createElement('div');
    this.#root.className = ROOT_CLASS;
    hot.getLayoutManager().register(SLOT_KEY, this.#root, { side: 'top' });
    this.#drag = new ChipDrag(ctx, this.#root, {
      accepts: (source, zone) => this.#accepts(source, zone),
      preview: (source, zone, index) => this.#preview(source, zone, index),
      commit: (source, zone, index) => this.#commitDrop(source, zone, index),
      remove: source => this.#remove(source),
      filter: (source, anchor) => this.#filterSource(source, anchor),
    });
    hot.addHook('afterDropdownMenuHide', this.#onFilterHide);
    controller.on('configChange', this.#render);
    controller.on('toggle', this.#render);
    controller.on('filterChange', this.#render);
    this.#render();
  }

  /**
   * The bar has no closed state: every zone is always in view.
   */
  open(): void {
    // Intentionally empty.
  }

  /**
   * Moves the focus to the Pivot switch, or to the start prompt while it shows.
   */
  focus(): void {
    this.#focus('switch');
  }

  /**
   * Takes the bar out of its layout slot and removes its listeners and controller subscriptions.
   */
  destroy(): void {
    if (this.#destroyed) {
      return;
    }

    const { hot, controller } = this.#ctx;

    this.#destroyed = true;
    this.#drag.destroy();
    this.#disposeRender?.();
    this.#disposeRender = null;
    this.#filterAnchor = null;
    controller.off('configChange', this.#render);
    controller.off('toggle', this.#render);
    controller.off('filterChange', this.#render);

    if (!hot.isDestroyed) {
      hot.removeHook('afterDropdownMenuHide', this.#onFilterHide);
      hot.getLayoutManager().unregister(SLOT_KEY, 'top');
    }

    this.#root.remove();
  }

  /**
   * Renders the bar from the controller's state. Every render builds new controls, so the focus goes
   * back to the control with the same focus id.
   */
  #render = (): void => {
    if (this.#destroyed) {
      return;
    }

    const ctx = this.#ctx;
    const { controller } = ctx;

    // A re-render replaces the chips, so a drag in progress is canceled first.
    if (this.#drag.dragging) {
      this.#drag.cancel();
    }

    const active = getDeepActiveElement(ctx.hot.rootDocument) as HTMLElement | null;
    const focusedId = active && this.#root.contains(active) ? active.dataset.focusId : undefined;
    const config = controller.getConfig();
    const on = controller.isPivotOn();
    const isEmpty = config.rows.length + config.columns.length + config.values.length === 0;

    if (ctx.ui.ariaTags) {
      this.#root.setAttribute('role', 'group');
      this.#root.setAttribute('aria-label', ctx.labels.pivotFields);
    }

    this.#disposeRender?.();
    this.#disposeRender = renderToolbar(ctx, this.#root, {
      on,
      config,
      fields: controller.getFields(),
      filters: controller.getFilteredFields(),
      swapBlock: swapAxesBlock(config),
      // The start state: an empty layout and the pivot off, until "Start from scratch". With the pivot
      // on (a layout emptied by Reset) the switch stays, to turn it off.
      start: ctx.wizard && isEmpty && (!on || ctx.ownTab) && !this.#startedFromScratch,
    }, this.#handlers);

    if (focusedId !== undefined) {
      this.#focus(focusedId);
    }
  };

  /**
   * What the controls of the bar call.
   */
  #handlers: ToolbarHandlers = {
    toggle: () => togglePivotView(this.#ctx),
    swap: () => this.#swap(),
    reset: () => {
      resetLayout(this.#ctx.controller);
      this.#ctx.announce(this.#ctx.labels.announce.reset());
    },
    guide: () => this.#ctx.startWizard(),
    scratch: () => {
      this.#startedFromScratch = true;
      this.#render();
      this.#focus('switch');
    },
    openMore: (anchor, keyboard) => {
      this.#openMenu(moreItems(this.#menuContext(anchor)), anchor, keyboard, this.#ctx.labels.moreOptions);
    },
    clickChip: (zone, key, anchor, keyboard) => this.#clickChip(zone, key, anchor, keyboard),
    removeChip: (zone, key) => this.#removeChip(zone, key),
    openAdd: (zone, anchor, keyboard) => {
      this.#openMenu(this.#addItems(zone, anchor), anchor, keyboard, this.#ctx.labels.addFieldButton(zone));
    },
  };

  /**
   * A pill label was activated: Values open the aggregation list, Filters the filter, Rows and Columns
   * the Subtotals menu (and Group by for a date). Each menu of a config zone ends with "Move", the
   * keyboard alternative of a drag; after a move the focus goes to the pill's label in its new place.
   * The click that ends a drag never gets here: the gesture swallows it.
   *
   * @param {Zone} zone The zone of the pill.
   * @param {string} key The key of the pill in its zone.
   * @param {HTMLElement} anchor The pill's label.
   * @param {boolean} keyboard Whether the label was activated without a pointer.
   */
  #clickChip(zone: Zone, key: string, anchor: HTMLElement, keyboard: boolean): void {
    if (zone === 'filters') {
      this.#openFilter(key, anchor);

      return;
    }

    const menuContext = this.#menuContext(anchor);
    const chip: ChipRef = zone === 'values' ? { zone, index: Number(key) } : { zone, field: key };
    // The id of a pill names its zone and, in Values, its index, so a move changes it.
    const focus = { id: anchor.dataset.focusId ?? '' };
    const move = moveSubmenu(chip, {
      ...menuContext,
      change: (partial) => {
        const before = this.#ctx.controller.getConfig();

        this.#changeFromMenu(partial);
        focus.id = movedFocusId(chip, before, this.#ctx.controller.getConfig());
      },
    });
    const items = zone === 'values'
      ? [...aggregationItems(Number(key), menuContext), separator(), move]
      : [subtotalItems(key, menuContext), ...groupByItems(key, menuContext), move];

    this.#openMenu(items, anchor, keyboard, anchor.title, focus);
  }

  /**
   * A pill's remove button (or Delete on its label): takes the field out of its zone, or clears the
   * filter.
   *
   * @param {Zone} zone The zone of the pill.
   * @param {string} key The key of the pill in its zone.
   */
  #removeChip(zone: Zone, key: string): void {
    const { controller, labels } = this.#ctx;

    if (zone === 'filters') {
      const label = fieldLabel(key, controller.getFields());

      controller.clearFilter(key);
      this.#ctx.announce(labels.announce.filterCleared(label));
      this.#focus('add:filters');
    } else {
      this.#remove(zone === 'values' ? { zone, index: Number(key) } : { zone, field: key });
    }
  }

  /**
   * Returns the items of a zone's add menu.
   *
   * @param {Zone} zone The zone.
   * @param {HTMLElement} anchor The add button.
   * @returns {PivotMenuItem[]}
   */
  #addItems(zone: Zone, anchor: HTMLElement): PivotMenuItem[] {
    const menuContext = this.#menuContext(anchor);

    if (zone === 'filters') {
      return filterAddItems(menuContext, this.#ctx.controller.getFilteredFields().length > 0);
    }

    return zone === 'values' ? valueAddItems(menuContext) : axisAddItems(zone, menuContext);
  }

  /**
   * Builds the context of the menu builders, bound to the controller. Filters open at `anchor`; config
   * changes go through `applyChange`, so the first change while the pivot is off turns it on. It is
   * built when a menu opens, so the items read the current layout.
   *
   * @param {HTMLElement} anchor The control the menu opens from.
   * @returns {MenuContext}
   */
  #menuContext(anchor: HTMLElement): MenuContext {
    const { controller, labels } = this.#ctx;

    return {
      config: controller.getConfig(),
      fields: controller.getFields(),
      labels,
      change: partial => this.#changeFromMenu(partial),
      openFilter: field => this.#openFilter(field, anchor),
      clearAllFilters: () => {
        controller.clearAllFilters();
        this.#ctx.announce(labels.announce.filtersCleared());
      },
      fieldItems: (field, limit) => controller.getFieldItems(field, limit),
      autoDateUnits: field => controller.autoDateUnits(field),
    };
  }

  /**
   * Applies the change of a menu pick and announces the pill that came, went, or moved.
   *
   * @param {Partial<PivotConfig>} partial The changed config keys.
   */
  #changeFromMenu(partial: Partial<PivotConfig>): void {
    const { controller, labels } = this.#ctx;
    const before = controller.getConfig();
    const fieldsBefore = controller.getFields();

    applyChange(controller, partial);

    // A grouping adds and removes fields, so the labels come from the fields of both layouts.
    const message = describeChange(
      labels, before, controller.getConfig(), [...controller.getFields(), ...fieldsBefore]
    );

    if (message !== null) {
      this.#ctx.announce(message);
    }
  }

  /**
   * Opens a menu at `anchor`. When it closes, the focus goes back to the control with the anchor's
   * focus id: a pick re-renders the bar, so the anchor itself is gone by then.
   *
   * @param {PivotMenuItem[]} items The items.
   * @param {HTMLElement} anchor The control the menu opens from.
   * @param {boolean} keyboard Whether the control was activated without a pointer.
   * @param {string} ariaLabel The accessible name of the menu.
   * @param {{ id: string }} [focus] The focus id to go back to, read when the menu closes: a pick may
   * change it. The anchor's id by default.
   */
  #openMenu(
    items: PivotMenuItem[], anchor: HTMLElement, keyboard: boolean, ariaLabel: string,
    focus: { id: string } = { id: anchor.dataset.focusId ?? '' },
  ): void {
    openPivotMenu(this.#ctx, anchor, items, {
      ariaLabel,
      selectFirstItem: keyboard,
      resolveFocusTarget: () => this.#focusTarget(focus.id),
    });
  }

  /**
   * Opens the filter of `field` at `anchor` and remembers the anchor for `#onFilterHide`.
   *
   * @param {string} field The field key.
   * @param {HTMLElement} anchor The control the filter opens at.
   */
  #openFilter(field: string, anchor: HTMLElement): void {
    this.#filterAnchor = { id: anchor.dataset.focusId ?? 'add:filters', el: anchor };
    // A field of a grouped date opens the value checklist; it hands the focus back as the menu does.
    openFieldFilter(this.#ctx, field, anchor, {
      restoreFocus: () => {
        if (anchor.isConnected) {
          anchor.focus();
        }

        this.#onFilterHide();
      },
    });
  }

  /**
   * A chip was dropped on the Filters zone: opens the filter of its field there.
   *
   * @param {ChipRef} source The dropped chip.
   * @param {HTMLElement} anchor The Filters zone.
   */
  #filterSource(source: ChipRef, anchor: HTMLElement): void {
    const field = sourceField(this.#ctx.controller.getConfig(), source);

    if (field !== undefined) {
      this.#openFilter(field, anchor);
    }
  }

  /**
   * The filter menu of the source grid closed. The filters bridge gives the focus back to the anchor,
   * but a filter that applied re-rendered the bar and replaced it, so the control with the same focus
   * id takes the focus (or the add button of Filters).
   */
  #onFilterHide = (): void => {
    const anchor = this.#filterAnchor;

    this.#filterAnchor = null;

    if (anchor && !anchor.el.isConnected) {
      this.#focus(anchor.id.startsWith('chip:filters:') ? anchor.id : 'add:filters');
    }
  };

  /**
   * Tells whether a zone takes a dragged chip: the drop rules of the field list, an actual change.
   *
   * @param {ChipRef} source The dragged chip.
   * @param {ConfigZone} zone The zone.
   * @returns {boolean}
   */
  #accepts(source: ChipRef, zone: ConfigZone): boolean {
    const { controller } = this.#ctx;
    const config = controller.getConfig();
    const next = dropInto(
      config, source, zone, config[zone].length, controller.getFields(), field => controller.autoDateUnits(field)
    );

    return next !== config;
  }

  /**
   * Returns the drag feedback of a chip drop at `index`: `null` when it changes nothing, else the axis
   * pills it takes out of another zone.
   *
   * @param {ChipRef} source The dragged chip.
   * @param {ConfigZone} zone The zone under the pointer.
   * @param {number} index The `dropInto` slot.
   * @returns {Array|null}
   */
  #preview(source: ChipRef, zone: ConfigZone, index: number): { zone: AxisZone; index: number }[] | null {
    const { controller } = this.#ctx;
    const config = controller.getConfig();
    const next = dropInto(
      config, source, zone, index, controller.getFields(), field => controller.autoDateUnits(field)
    );

    return sameConfig(next, config) ? null : leavingPills(config, next, source);
  }

  /**
   * Applies a chip drop, then flashes the moved chip, focuses its label, and announces its new place.
   *
   * @param {ChipRef} source The dropped chip.
   * @param {ConfigZone} zone The zone it landed in.
   * @param {number} index The `dropInto` slot.
   */
  #commitDrop(source: ChipRef, zone: ConfigZone, index: number): void {
    const ctx = this.#ctx;
    const { controller } = ctx;
    const config = controller.getConfig();
    const field = sourceField(config, source);

    if (field === undefined) {
      return;
    }

    const next = dropInto(
      config, source, zone, index, controller.getFields(), key => controller.autoDateUnits(key)
    );
    // Values may repeat, so the moved value is found by its slot, never by field and aggregation.
    const at = droppedAt(config, source, zone, index, next);

    applyChange(controller, next);
    flashPill(ctx, pillAt(this.#root, zone, at));
    this.#focus(`chip:${zone}:${zone === 'values' ? String(at) : field}`);

    const after = controller.getConfig();
    const fields = controller.getFields();
    const label = zone === 'values' ? valueChipLabels(after.values, fields)[at] : fieldLabel(field, fields);

    ctx.announce(ctx.labels.announce.moved(label ?? fieldLabel(field, fields), zone, at + 1, after[zone].length));
  }

  /**
   * Removes a pill (its remove button, or a drop outside the bar) through `applyChange`, then focuses
   * the add button of its zone.
   *
   * @param {ChipRef} source The pill.
   */
  #remove(source: ChipRef): void {
    const ctx = this.#ctx;
    const { controller } = ctx;
    const config = controller.getConfig();
    const fields = controller.getFields();
    const label = source.zone === 'values'
      ? valueChipLabels(config.values, fields)[source.index]
      : fieldLabel(source.field, fields);

    applyChange(controller, removeChip(config, source));

    if (label !== undefined) {
      ctx.announce(ctx.labels.announce.removed(label, source.zone));
    }

    this.#focus(`add:${source.zone}`);
  }

  /**
   * Swaps Rows and Columns through `applyChange`. The pills that change axis slide to their new zone
   * (matched by field key), and the icon turns. The focus stays on the swap button.
   */
  #swap(): void {
    const ctx = this.#ctx;
    const { controller } = ctx;
    const config = controller.getConfig();
    const active = getDeepActiveElement(ctx.hot.rootDocument);
    const hadFocus = active !== null && this.#root.contains(active);

    if (swapAxesBlock(config) !== null) {
      return;
    }

    flipByKey(ctx, this.#root, '[data-chip]', axisKey, () => applyChange(controller, swapAxes(config)));

    const swap = this.#root.querySelector<HTMLElement>(focusSelector('swap'));

    playSwapTurn(ctx, swap);
    ctx.announce(ctx.labels.announce.swapped());

    if (hadFocus && swap) {
      swap.focus();
    }
  }

  /**
   * Looks up the control that takes the focus for a focus id: that control, else the add button of its
   * zone, else the switch, else the first button of the start prompt.
   *
   * @param {string} id The `data-focus-id` value.
   * @returns {HTMLElement|null}
   */
  #focusTarget(id: string): HTMLElement | null {
    const root = this.#root;
    const zone = id.split(':')[1];

    return root.querySelector<HTMLElement>(focusSelector(id))
      ?? (zone ? root.querySelector<HTMLElement>(focusSelector(`add:${zone}`)) : null)
      ?? root.querySelector<HTMLElement>(focusSelector('switch'))
      ?? root.querySelector<HTMLElement>(focusSelector('scratch'))
      // A bar without a switch (a pivot in a sheet tab of its own): its first control.
      ?? root.querySelector<HTMLElement>('[data-focus-id]');
  }

  /**
   * Moves the focus to the control of a focus id, or to its fallback.
   *
   * @param {string} id The `data-focus-id` value.
   */
  #focus(id: string): void {
    this.#focusTarget(id)?.focus();
  }
}

/**
 * Mounts the zone bar in the `top` layout slot of the source grid.
 *
 * @param {PivotUiContext} ctx The context of the fields UI.
 * @param {FieldsUiState} state The state that outlives the mount. The bar keeps none.
 * @returns {FieldsUi}
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function createToolbar(ctx: PivotUiContext, state: FieldsUiState): FieldsUi {
  return new Toolbar(ctx);
}
