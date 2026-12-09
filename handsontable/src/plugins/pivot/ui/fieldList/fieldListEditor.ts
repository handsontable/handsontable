import { createSearchInput } from '../../../../utils/ui/controls/textInput';
import type { TextInputHandle } from '../../../../utils/ui/controls/types';
import { sameConfig } from '../../engine';
import type { FieldDescriptor, FieldItem, PivotConfig } from '../../engine';
import {
  checkField, dropInto, droppedAt, isDuplicateDrop, isFieldUsed, leavingPills, removeChip, removeDate, removeField,
  sourceField, swapAxes, swapAxesBlock,
} from '../common/actions';
import type { AutoDateUnits, AxisZone, ChipRef, ConfigZone, FieldSource, Zone } from '../common/actions';
import { playSwapTurn } from '../common/controls';
import { fieldLabel } from '../common/labels';
import { openPivotMenu } from '../common/menu';
import { addToItems, aggregationItems, moveSubmenu, separator } from '../common/menus';
import type { MenuContext, PivotMenuItem } from '../common/menus';
import { groupByItems, subtotalItems } from '../common/totalsMenus';
import type { PivotUiContext } from '../context';
import { flashPill, pillAt } from '../drag/dragFeedback';
import { flipByKey } from '../drag/flip';
import { FieldListDrag } from './drag';
import { CHIPS_CLASS, SWAP_CLASS, renderFields, renderZones } from './view';
import type { Dispose, ViewState } from './view';

const BLOCK = 'ht-pivot-field-list';

/**
 * A filtered field with the summary of its filter.
 */
export interface FieldFilterSummary {
  field: string;
  summary: string;
}

/**
 * Options of `FieldListEditor`.
 */
export interface FieldListOptions {
  /**
   * The fields of the pivot.
   */
  fields: FieldDescriptor[];
  /**
   * The config the editor shows.
   */
  config: PivotConfig;
  /**
   * Called after every edit with the full next config. The editor does not re-render on its own;
   * pass the accepted config back through `update({ config })`.
   */
  onChange(config: PivotConfig): void;
  /**
   * Opens the filter UI for a field. Without it there is no Filters zone and no "Filter <Field>…" item.
   */
  onFilter?(field: string, anchor: HTMLElement): void;
  /**
   * Clears a field's filter (a filter pill's remove button).
   */
  onClearFilter?(field: string): void;
  /**
   * Clears every filter. With it, the Filters zone header shows "Clear all filters" while any filter
   * is active.
   */
  onClearAllFilters?(): void;
  /**
   * The active filters.
   */
  filters?: FieldFilterSummary[];
  /**
   * Up to `limit` values of a field as keys with labels, and the full count: the base items of a
   * Values pill's "Show values as" menu. Wire it to `(f, n) => controller.getFieldItems(f, n)`.
   * Without it, a base item list offers only "(previous)" and "(next)".
   */
  fieldItems?(field: string, limit: number): { items: FieldItem[]; total: number };
  /**
   * The units a date field with no grouping gets when it is checked or dropped into Rows or Columns.
   * Wire it to `f => controller.autoDateUnits(f)`. Without it, a date is added ungrouped.
   */
  autoDateUnits?: AutoDateUnits;
}

/**
 * The part of the state that `update()` can change.
 */
export interface FieldListUpdate {
  config?: PivotConfig;
  fields?: FieldDescriptor[];
  filters?: FieldFilterSummary[];
}

/**
 * Escapes a value for use inside a quoted attribute selector.
 *
 * @param {string} value The attribute value.
 * @returns {string}
 */
function escapeAttr(value: string): string {
  return value.replace(/["\\]/g, '\\$&');
}

/**
 * A controlled editor for a `PivotConfig`: a searchable field list with checkboxes and four drop zones
 * (Filters, Columns, Rows, Values). It renders into `root` and reports edits through `onChange`; it
 * never applies anything itself.
 */
export class FieldListEditor {
  /**
   * The context of the pivot UI.
   */
  readonly #ctx: PivotUiContext;
  /**
   * The element the editor renders into.
   */
  readonly #root: HTMLElement;
  /**
   * The options the editor was created with.
   */
  readonly #options: FieldListOptions;
  /**
   * The state the view renders from.
   */
  #state: Required<FieldListUpdate>;
  /**
   * The text of the search box.
   */
  #query = '';
  /**
   * The focus id of the list checkbox that holds the single tab stop (`field:<key>`, `date:<date>`).
   */
  #active: string | null = null;
  /**
   * The search box.
   */
  readonly #search: TextInputHandle;
  /**
   * The element that holds the list of fields.
   */
  readonly #list: HTMLElement;
  /**
   * The element that holds the zones.
   */
  readonly #zones: HTMLElement;
  /**
   * The drag and drop of field rows and zone pills.
   */
  readonly #drag: FieldListDrag;
  /**
   * The pill a drop placed, flashed by the render that the drop's `onChange` runs.
   */
  #dropped: { zone: ConfigZone; index: number } | null = null;
  /**
   * Closes the menu this editor opened last.
   */
  #closeMenu: (() => void) | null = null;
  /**
   * The focus id of the element that takes the focus when the open menu closes. A "Move" pick changes
   * it to the moved pill's new id.
   */
  #menuFocusId = '';
  /**
   * The focus id of what opened the last filter UI, for `restoreFocus()`.
   */
  #filterFocusId: string | null = null;
  /**
   * Removes the listeners of the editor's own elements.
   */
  readonly #removeListeners: Dispose[];
  /**
   * Removes what the last render of the field rows added.
   */
  #fieldDisposers: Dispose[] = [];
  /**
   * Removes what the last render of the zones added.
   */
  #zoneDisposers: Dispose[] = [];

  /**
   * @param {PivotUiContext} ctx The context of the pivot UI.
   * @param {HTMLElement} root The element to render into.
   * @param {FieldListOptions} options The fields, the config, and the callbacks.
   */
  constructor(ctx: PivotUiContext, root: HTMLElement, options: FieldListOptions) {
    const { rootDocument } = ctx.ui;
    const { eventManager, labels } = ctx;

    this.#ctx = ctx;
    this.#root = root;
    this.#options = options;
    this.#state = {
      config: options.config,
      fields: options.fields,
      filters: options.filters ?? [],
    };
    this.#search = createSearchInput({
      ...ctx.ui,
      id: ctx.createId('field-search'),
      label: labels.view.searchName,
      hideLabel: true,
      placeholder: labels.view.search,
      className: `${BLOCK}__search`,
    });
    this.#search.control.dataset.focusId = 'search';
    this.#list = rootDocument.createElement('div');
    this.#list.className = `${BLOCK}__fields`;
    this.#zones = rootDocument.createElement('div');
    this.#zones.className = `${BLOCK}__zones`;

    root.classList.add(BLOCK);
    root.replaceChildren(this.#search.element, this.#list, this.#zones);

    this.#removeListeners = [
      eventManager.addEventListener(this.#search.control, 'input', this.#onSearch),
      eventManager.addEventListener(this.#search.control, 'keydown', this.#onSearchKeyDown),
      eventManager.addEventListener(this.#list, 'change', this.#onCheck),
      eventManager.addEventListener(this.#list, 'keydown', this.#onListKeyDown),
      eventManager.addEventListener(this.#list, 'focusin', this.#onListFocus),
      eventManager.addEventListener(this.#zones, 'click', this.#onZoneClick),
    ];
    this.#drag = new FieldListDrag(ctx, root, {
      sourceOf: el => this.#sourceOf(el),
      accepts: (source, zone) => this.#accepts(source, zone),
      preview: (source, zone, index) => this.#preview(source, zone, index),
      drop: (source, zone, index, zoneEl) => this.#drop(source, zone, index, zoneEl),
      remove: source => this.#removeChip(source),
    });
    this.#render();
  }

  /**
   * Re-renders with a new config, filters, or fields.
   *
   * @param {FieldListUpdate} partial The keys that changed.
   */
  update(partial: FieldListUpdate): void {
    this.#state = { ...this.#state, ...partial };
    this.#render();
  }

  /**
   * Puts focus back where the last filter UI was opened from (the filter pill, the field row; a drop
   * on Filters: the new filter pill), when focus was lost to the body or went to the source grid (the
   * dropdown menu returns it to the highlighted cell when it closes). Applying a filter re-renders
   * the zones before the filter UI hands focus back to its anchor, which is detached by then. Hosts
   * call it when the filter UI closes.
   */
  restoreFocus(): void {
    const { rootDocument } = this.#ctx.ui;
    const focusId = this.#filterFocusId;
    const active = rootDocument.activeElement;

    this.#filterFocusId = null;

    if (focusId && (!active || active === rootDocument.body || this.#ctx.hot.rootElement.contains(active))) {
      this.#focus(focusId);
    }
  }

  /**
   * Closes the menu the editor opened, cancels any drag, removes the listeners, and empties `root`.
   */
  destroy(): void {
    this.#drag.destroy();
    this.#closeMenu?.();
    this.#closeMenu = null;
    this.#removeListeners.forEach(remove => remove());
    this.#removeListeners.length = 0;
    this.#disposeFields();
    this.#disposeZones();
    this.#search.destroy();
    this.#root.replaceChildren();
    this.#root.classList.remove(BLOCK);
  }

  /**
   * Returns the state the view renders from.
   *
   * @returns {ViewState}
   */
  #view(): ViewState {
    return {
      ...this.#state,
      showFilters: this.#options.onFilter !== undefined,
      canClearAllFilters: this.#options.onClearAllFilters !== undefined,
      swapBlock: swapAxesBlock(this.#state.config),
      query: this.#query,
      active: this.#active,
    };
  }

  /**
   * Removes what the last render of the field rows added.
   */
  #disposeFields(): void {
    this.#fieldDisposers.forEach(dispose => dispose());
    this.#fieldDisposers = [];
  }

  /**
   * Removes what the last render of the zones added.
   */
  #disposeZones(): void {
    this.#zoneDisposers.forEach(dispose => dispose());
    this.#zoneDisposers = [];
  }

  /**
   * Renders the field rows.
   */
  #renderFields(): void {
    this.#disposeFields();
    this.#fieldDisposers = renderFields(this.#ctx, this.#list, this.#view());
  }

  /**
   * Renders the field rows and the zones, and puts the focus back on the element with the focus id
   * the focused one had.
   */
  #render(): void {
    const active = this.#ctx.ui.rootDocument.activeElement as HTMLElement | null;
    const focusId = active && active !== this.#search.control && this.#root.contains(active)
      ? active.dataset.focusId : undefined;

    this.#drag.cancel();
    this.#renderFields();
    this.#disposeZones();
    this.#zoneDisposers = renderZones(this.#ctx, this.#zones, this.#view(), this.#swap);

    if (this.#dropped) {
      flashPill(this.#ctx, pillAt(this.#zones, this.#dropped.zone, this.#dropped.index));
      this.#dropped = null;
    }

    if (focusId) {
      this.#focus(focusId);
    }
  }

  /**
   * The swap button: reports Rows and Columns swapped. When the caller re-renders right away, the
   * pills that change axis slide to their new zone and the icon turns.
   */
  #swap = (): void => {
    const { config } = this.#state;
    const axisKey = (el: HTMLElement): string | undefined => {
      const zone = el.closest<HTMLElement>('[data-zone]')?.dataset.zone;

      return zone === 'rows' || zone === 'columns' ? el.dataset.key : undefined;
    };

    if (swapAxesBlock(config) !== null) {
      return;
    }

    flipByKey(
      this.#ctx, this.#zones, `.${CHIPS_CLASS} > [data-chip]`, axisKey,
      () => this.#options.onChange(swapAxes(config)),
    );
    playSwapTurn(this.#ctx, this.#zones.querySelector<HTMLElement>(`.${SWAP_CLASS}`));
  };

  /**
   * Reports a config that differs from the current one.
   *
   * @param {PivotConfig} next The config after an edit.
   */
  #apply(next: PivotConfig): void {
    // Not JSON: a base item key may be the BLANK symbol or a non-finite number, which JSON drops or nulls.
    if (!sameConfig(next, this.#state.config)) {
      this.#options.onChange(next);
    }
  }

  /**
   * Finds the element with a focus id.
   *
   * @param {string} focusId The focus id.
   * @returns {HTMLElement|null}
   */
  #find(focusId: string): HTMLElement | null {
    return this.#root.querySelector<HTMLElement>(`[data-focus-id="${escapeAttr(focusId)}"]`);
  }

  /**
   * Returns the element that takes the focus for `focusId`. A date heading that is gone (ungrouped)
   * hands focus to the date's own row; a chip that is gone to its zone's first chip; else the search.
   *
   * @param {string} focusId The focus id.
   * @returns {HTMLElement}
   */
  #focusTarget(focusId: string): HTMLElement {
    const zone = focusId.split(':')[1];

    return this.#find(focusId)
      ?? (focusId.startsWith('date:') ? this.#find(`field:${focusId.slice('date:'.length)}`) : null)
      ?? (zone ? this.#root.querySelector<HTMLElement>(`[data-zone="${escapeAttr(zone)}"] [data-action="chip"]`) : null)
      ?? this.#search.control;
  }

  /**
   * Focuses the element with `focusId`, or its fallback.
   *
   * @param {string} focusId The focus id.
   */
  #focus(focusId: string): void {
    this.#focusTarget(focusId).focus();
  }

  /**
   * Opens a menu under `anchor`. The focus returns to the element with `focusId` when it closes.
   *
   * @param {PivotMenuItem[]} items The items.
   * @param {HTMLElement} anchor The control the menu is opened from.
   * @param {string} focusId The focus id of the element that takes the focus on close.
   * @param {boolean} byKeyboard Whether the keyboard opened the menu: the first item is selected then.
   * @param {HTMLElement} [positionTarget] The element the menu lines up under, when not the anchor.
   */
  #openMenu(
    items: PivotMenuItem[], anchor: HTMLElement, focusId: string, byKeyboard: boolean, positionTarget?: HTMLElement,
  ): void {
    if (items.length === 0) {
      return;
    }

    this.#menuFocusId = focusId;

    const handle = openPivotMenu(this.#ctx, anchor, items, {
      // A pill's label carries its text as the title; a field's checkbox sits in its label.
      ariaLabel: anchor.getAttribute('aria-label') || anchor.title || anchor.closest('label')?.textContent
        || undefined,
      selectFirstItem: byKeyboard,
      positionTarget,
      resolveFocusTarget: () => this.#focusTarget(this.#menuFocusId),
    });

    this.#closeMenu = () => handle.close();
  }

  /**
   * Builds the shared menu context. `change` merges the changed lists into the current config;
   * filters open at `anchor`.
   *
   * @param {HTMLElement} anchor The control a menu is opened from.
   * @returns {MenuContext}
   */
  #menuContext(anchor: HTMLElement): MenuContext {
    const { config, fields } = this.#state;
    const { onFilter, onClearAllFilters, fieldItems, autoDateUnits } = this.#options;

    return {
      config,
      fields,
      labels: this.#ctx.labels,
      change: partial => this.#apply({ ...config, ...partial }),
      openFilter: onFilter ? (field) => {
        this.#openFilter(field, anchor, anchor.dataset.field === field ? `field:${field}` : anchor.dataset.focusId);
      } : undefined,
      clearAllFilters: onClearAllFilters ? () => onClearAllFilters() : undefined,
      fieldItems: fieldItems ? (field, limit) => fieldItems(field, limit) : undefined,
      autoDateUnits,
    };
  }

  /**
   * Opens the filter UI of a field and remembers what opened it.
   *
   * @param {string} field The field.
   * @param {HTMLElement} anchor The element the filter UI opens at.
   * @param {string} [focusId] The focus id of what opened it; the field's filter pill by default.
   */
  #openFilter(field: string, anchor: HTMLElement, focusId = `chip:filters:${field}`): void {
    this.#filterFocusId = focusId;
    this.#options.onFilter?.(field, anchor);
  }

  /**
   * The search box changed: the list shows the fields that match.
   */
  #onSearch = (): void => {
    this.#query = this.#search.getValue();
    this.#renderFields();
  };

  /**
   * ArrowDown in the search box moves the focus to the list.
   *
   * @param {KeyboardEvent} event The key event.
   */
  #onSearchKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.#list.querySelector<HTMLElement>('input[tabindex="0"]')?.focus();
    }
  };

  /**
   * A checkbox of the list changed: a field is added or removed, or a grouped date as a whole.
   *
   * @param {Event} event The change event.
   */
  #onCheck = (event: Event): void => {
    const box = event.target as HTMLInputElement;
    const date = box.closest<HTMLElement>('[data-date-group]')?.dataset.dateGroup;

    if (date !== undefined) {
      this.#checkDate(date, box.checked);

      return;
    }

    const key = box.closest<HTMLElement>('[data-field]')?.dataset.field;
    const field = this.#state.fields.find(f => f.key === key);

    if (!field) {
      return;
    }

    this.#active = `field:${field.key}`;
    // Numbers go to Values, everything else to Rows; Columns only by a drag or a menu.
    this.#apply(box.checked
      ? checkField(this.#state.config, field, undefined, this.#options.autoDateUnits)
      : removeField(this.#state.config, field.key));
    // Rebuilt from the config, so a rejected edit does not leave the box showing the click.
    this.#renderFields();
    this.#focus(this.#active);
  };

  /**
   * A grouped date's heading checkbox. Unchecked, every field of the date leaves the zones and the
   * grouping ends (`removeDate`). Checked (from unchecked or mixed), each unused field of the date
   * goes where checking it puts it, coarse to fine.
   *
   * @param {string} date The key of the date field.
   * @param {boolean} checked The new state of the checkbox.
   */
  #checkDate(date: string, checked: boolean): void {
    const { config, fields } = this.#state;
    const next = checked
      ? fields.filter(f => f.group?.field === date && !isFieldUsed(config, f.key))
        .reduce((acc, f) => checkField(acc, f, undefined, this.#options.autoDateUnits), config)
      : removeDate(config, date);

    this.#active = `date:${date}`;
    this.#apply(next);
    this.#renderFields();
    this.#focus(this.#active);
  }

  /**
   * The focus moved inside the list: the focused checkbox takes the list's single tab stop.
   *
   * @param {FocusEvent} event The focus event.
   */
  #onListFocus = (event: FocusEvent): void => {
    const focusId = (event.target as HTMLElement).dataset.focusId;

    if (focusId && focusId !== this.#active) {
      this.#active = focusId;

      this.#list.querySelectorAll<HTMLInputElement>('input[data-focus-id]').forEach((box) => {
        box.tabIndex = box.dataset.focusId === focusId ? 0 : -1;
      });
    }
  };

  /**
   * The keys of the list: the arrows, Home, and End move between the checkboxes; Enter on a field
   * opens its "Add to" menu.
   *
   * @param {KeyboardEvent} event The key event.
   */
  #onListKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement;
    const focusId = target.dataset.focusId;

    if (!focusId) {
      return;
    }

    const ids = [...this.#list.querySelectorAll<HTMLElement>('input[data-focus-id]')]
      .map(box => box.dataset.focusId as string);
    const index = ids.indexOf(focusId);
    const moves: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: ids.length - 1 };

    if (event.key in moves) {
      const next = ids[Math.max(0, Math.min(ids.length - 1, moves[event.key] as number))];

      event.preventDefault();

      if (next) {
        this.#focus(next);
      }

      return;
    }

    const row = target.closest<HTMLElement>('[data-field]');
    const key = row?.dataset.field;

    // Enter on a field opens "Add to"; the date heading is not a field and has no menu.
    if (event.key === 'Enter' && row && key !== undefined) {
      event.preventDefault();
      // The menu listens for keys on the document: this Enter would run its first item at once.
      event.stopPropagation();
      this.#openMenu(addToItems(key, this.#menuContext(row)), target, `field:${key}`, true, row);
    }
  };

  /**
   * A click in the zones: "Clear all filters", a pill's label, or a pill's remove button.
   *
   * @param {MouseEvent} event The click event.
   */
  #onZoneClick = (event: MouseEvent): void => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');

    if (!button) {
      return;
    }

    if (button.dataset.action === 'clear-filters') {
      this.#options.onClearAllFilters?.();

      return;
    }

    const zone = button.closest<HTMLElement>('[data-zone]')?.dataset.zone as Zone | undefined;
    const key = button.closest<HTMLElement>('[data-key]')?.dataset.key;

    if (!zone || key === undefined) {
      return;
    }

    if (button.dataset.action !== 'remove') {
      this.#clickChip(zone, key, button, event.detail === 0);
    } else if (event.detail <= 1) {
      // The pills reflow after a removal, so a double-click's second click would hit the next
      // remove button. Keyboard activation sends `detail` 0.
      this.#remove(zone, key);
    }
  };

  /**
   * A pill label was activated: a Values pill opens its aggregation list, a filter pill its filter
   * UI, a Rows or Columns pill its field menu ("Subtotals", "Group by"). Each menu of a config zone
   * ends with "Move". The click that ends a drag never gets here (the shared gesture swallows it).
   *
   * @param {string} zone The pill's zone.
   * @param {string} key The pill's key: a field, or the index of a value.
   * @param {HTMLButtonElement} chip The pill's label.
   * @param {boolean} byKeyboard Whether the keyboard activated the label.
   */
  #clickChip(zone: Zone, key: string, chip: HTMLButtonElement, byKeyboard: boolean): void {
    if (zone === 'filters') {
      this.#openFilter(key, chip);

      return;
    }

    const context = this.#menuContext(chip);
    const ref: ChipRef = zone === 'values' ? { zone, index: Number(key) } : { zone, field: key };
    // A moved pill changes its focus id (its zone, or a value's index): the focus follows it.
    const moveContext: MenuContext = {
      ...context,
      change: (partial) => {
        this.#menuFocusId = this.#movedFocusId(ref, { ...this.#state.config, ...partial }) ?? this.#menuFocusId;
        context.change(partial);
      },
    };
    const items = ref.zone === 'values'
      ? [...aggregationItems(ref.index, context), separator(), moveSubmenu(ref, moveContext)]
      : [subtotalItems(key, context), ...groupByItems(key, context), moveSubmenu(ref, moveContext)];

    this.#openMenu(items, chip, chip.dataset.focusId ?? '', byKeyboard);
  }

  /**
   * Returns the focus id of a pill's label after a "Move" pick, or `null` when the pill is gone (a
   * date that the move grouped).
   *
   * @param {ChipRef} chip The pill before the move.
   * @param {PivotConfig} next The config after the move.
   * @returns {string|null}
   */
  #movedFocusId(chip: ChipRef, next: PivotConfig): string | null {
    const { config } = this.#state;
    const value = chip.zone === 'values' ? config.values[chip.index] : undefined;
    // A reordered value keeps its object; a field moved into Values is appended.
    const index = value ? next.values.indexOf(value) : next.values.length - 1;
    const field = chip.zone === 'values' ? value?.field : chip.field;
    const axis = (['rows', 'columns'] as const)
      .find(zone => field !== undefined && next[zone].includes(field) && (!value || !config[zone].includes(field)));

    if (axis) {
      return `chip:${axis}:${field}`;
    }

    return index >= 0 && (value || next.values.length > config.values.length) ? `chip:values:${index}` : null;
  }

  /**
   * A pill's remove button: a filter pill clears that filter, a config pill leaves its zone.
   *
   * @param {string} zone The pill's zone.
   * @param {string} key The pill's key.
   */
  #remove(zone: Zone, key: string): void {
    if (zone === 'filters') {
      this.#options.onClearFilter?.(key);
    } else {
      this.#removeChip(zone === 'values' ? { zone, index: Number(key) } : { zone, field: key });
    }
  }

  /**
   * Reports the config without a pill.
   *
   * @param {ChipRef} chip The pill.
   */
  #removeChip(chip: ChipRef): void {
    this.#apply(removeChip(this.#state.config, chip));
  }

  /**
   * Returns what a press on `el` would drag: a field row, or a pill of a config zone.
   *
   * @param {Element} el The pressed element.
   * @returns {{ source: FieldSource, label: string }|null}
   */
  #sourceOf(el: Element): { source: FieldSource; label: string } | null {
    const item = el.closest<HTMLElement>('[data-drag]');

    if (!item || !this.#root.contains(item) || el.closest('[data-action="remove"]')) {
      return null;
    }

    const field = item.dataset.field;

    if (field !== undefined) {
      return { source: { zone: 'list', field }, label: fieldLabel(field, this.#state.fields) };
    }

    const zone = item.closest<HTMLElement>('[data-zone]')?.dataset.zone;
    const key = item.dataset.key ?? '';
    const label = item.querySelector('[data-action="chip"]')?.textContent ?? '';

    if (zone === 'values') {
      return { source: { zone, index: Number(key) }, label };
    }

    return zone === 'rows' || zone === 'columns' ? { source: { zone, field: key }, label } : null;
  }

  /**
   * Tells whether a zone accepts a drag. Filters accept any field when the caller can open a filter.
   * A config zone rejects a drop that changes nothing. A new copy of a field is rejected where the
   * field already is (`isDuplicateDrop`: Rows, Columns, Filters).
   *
   * @param {FieldSource} source What is dragged.
   * @param {string} zone The zone.
   * @returns {boolean}
   */
  #accepts(source: FieldSource, zone: Zone): boolean {
    const { config, fields } = this.#state;

    if (isDuplicateDrop(config, source, zone, this.#state.filters.map(f => f.field))) {
      return false;
    }

    if (zone === 'filters') {
      return this.#options.onFilter !== undefined;
    }

    return dropInto(config, source, zone, config[zone].length, fields, this.#options.autoDateUnits) !== config;
  }

  /**
   * Applies a drop: on Filters the filter UI opens, on a config zone the field is placed.
   *
   * @param {FieldSource} source What was dragged.
   * @param {string} zone The zone it was dropped on.
   * @param {number} index The slot in the zone.
   * @param {HTMLElement} zoneEl The zone's element.
   */
  #drop(source: FieldSource, zone: Zone, index: number, zoneEl: HTMLElement): void {
    const field = sourceField(this.#state.config, source);

    if (field === undefined) {
      return;
    }

    if (zone === 'filters') {
      this.#openFilter(field, zoneEl);

      return;
    }

    const { config, fields } = this.#state;
    const next = dropInto(config, source, zone, index, fields, this.#options.autoDateUnits);

    // The caller re-renders inside `onChange` (or never): only that render flashes the dropped pill.
    this.#dropped = { zone, index: droppedAt(config, source, zone, index, next) };
    this.#apply(next);
    this.#dropped = null;
  }

  /**
   * Drag feedback for a drop at `index` in `zone`: `null` when it changes nothing, else the axis
   * pills it takes out of another zone.
   *
   * @param {FieldSource} source What is dragged.
   * @param {string} zone The zone under the pointer.
   * @param {number} index The slot in the zone.
   * @returns {Array<{ zone: string, index: number }>|null}
   */
  #preview(source: FieldSource, zone: ConfigZone, index: number): { zone: AxisZone; index: number }[] | null {
    const { config, fields } = this.#state;
    const next = dropInto(config, source, zone, index, fields, this.#options.autoDateUnits);

    return sameConfig(next, config) ? null : leavingPills(config, next, source);
  }
}
