import { togglePivotView } from '../common/toggleView';
import type { PivotConfig } from '../../engine';
import { describeChange } from '../common/announceChange';
import { applyChange, resetLayout } from '../common/applyChange';
import { fieldLabel } from '../common/labels';
import type { PivotMenuItem } from '../common/menus';
import { createStartPrompt } from '../common/startPrompt';
import type { StartPrompt } from '../common/startPrompt';
import { moreItems } from '../common/totalsMenus';
import { openFieldFilter } from '../common/valueFilter';
import type { PivotUiContext } from '../context';
import { FieldListEditor } from '../fieldList/fieldListEditor';
import { createFieldPane } from '../fieldList/fieldPane';
import type { FieldPane } from '../fieldList/fieldPane';
import type { FieldsUi, FieldsUiState } from '../fieldsUi';

/**
 * The key the pane is registered under in the layout manager.
 */
const LAYOUT_KEY = 'pivot';
const BLOCK = 'ht-pivot-sidebar';

/**
 * The sidebar: the field pane in the `end` layout slot of the source grid, with the Pivot switch,
 * Reset, More (the totals settings), collapse, and the field list editor. Every edit applies at once,
 * and the first edit while the pivot is off turns it on. On an empty layout with the `wizard` option
 * on it shows only the start prompt, until a layout exists or the user picks "Start from scratch".
 */
class Sidebar implements FieldsUi {
  /**
   * The context of the pivot UI.
   */
  readonly #ctx: PivotUiContext;
  /**
   * The state that outlives the mount (the collapsed pane).
   */
  readonly #state: FieldsUiState;
  /**
   * The pane.
   */
  readonly #pane: FieldPane;
  /**
   * The field list in the pane's body.
   */
  readonly #editor: FieldListEditor;
  /**
   * The wrapper of the start prompt in the pane's body, shown in the start state.
   */
  readonly #start: HTMLElement;
  /**
   * The start prompt, while the start state shows.
   */
  #prompt: StartPrompt | null = null;
  /**
   * The user picked "Start from scratch": the field list shows, also on an empty layout, until the
   * pane is built again.
   */
  #builtByHand = false;

  /**
   * @param {PivotUiContext} ctx The context of the fields UI.
   * @param {FieldsUiState} state The state that outlives the mount.
   */
  constructor(ctx: PivotUiContext, state: FieldsUiState) {
    const { hot, controller, labels } = ctx;

    this.#ctx = ctx;
    this.#state = state;
    this.#pane = createFieldPane(ctx, {
      title: labels.pivotFields,
      startTitle: labels.pivotTable,
      // A pivot in a sheet tab of its own has no source rows to switch back to.
      ...(ctx.ownTab ? {} : { switch: { onToggle: () => this.#togglePivot() } }),
      reset: { onReset: () => this.#reset() },
      more: { items: () => this.#moreItems() },
      collapse: { onCollapse: () => this.#toggleCollapsed() },
    });
    // The controls of the shared UI layer are scoped to `handsontable`.
    this.#pane.root.classList.add('handsontable', BLOCK);
    this.#editor = new FieldListEditor(ctx, this.#pane.body, {
      fields: controller.getFields(),
      config: controller.getConfig(),
      onChange: next => this.#change(next),
      onFilter: (field, anchor) => this.#openFilter(field, anchor),
      onClearFilter: field => this.#clearFilter(field),
      onClearAllFilters: () => this.#clearAllFilters(),
      filters: controller.getFilteredFields(),
      fieldItems: (field, limit) => controller.getFieldItems(field, limit),
      autoDateUnits: field => controller.autoDateUnits(field),
    });
    // After the editor, which fills the body.
    this.#start = hot.rootDocument.createElement('div');
    this.#start.className = `${BLOCK}__start ht-pivot-field-pane__start`;
    this.#pane.body.appendChild(this.#start);

    controller.on('configChange', this.#onConfigChange);
    controller.on('toggle', this.#onToggle);
    controller.on('filterChange', this.#onFilterChange);
    // After the plugin's filters bridge, which hands the focus to an anchor that an applied filter
    // detached.
    hot.addHook('afterDropdownMenuHide', this.#onFilterClosed);
    this.#renderHeader();
    hot.getLayoutManager().register(LAYOUT_KEY, this.#pane.root, { side: 'end' });
  }

  /**
   * Expands the pane when it is collapsed to its strip.
   */
  open(): void {
    if (this.#state.collapsed) {
      this.#toggleCollapsed();
    }
  }

  /**
   * Moves the focus to the Pivot switch, or to the start prompt while it shows alone. A pane without
   * a switch (a pivot in a sheet tab of its own) gives it to its first control.
   */
  focus(): void {
    (this.#pane.switch ?? this.#prompt?.scratch ?? this.#firstControl())?.focus();
  }

  /**
   * Returns the first control of the pane that takes the focus.
   *
   * @returns {HTMLElement|null}
   */
  #firstControl(): HTMLElement | null {
    return this.#pane.root.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled])');
  }

  /**
   * Takes the pane out of its layout slot and removes its listeners and controller subscriptions.
   */
  destroy(): void {
    const { hot, controller } = this.#ctx;

    controller.off('configChange', this.#onConfigChange);
    controller.off('toggle', this.#onToggle);
    controller.off('filterChange', this.#onFilterChange);

    if (!hot.isDestroyed) {
      hot.removeHook('afterDropdownMenuHide', this.#onFilterClosed);
      hot.getLayoutManager().unregister(LAYOUT_KEY, 'end');
    }

    this.#prompt?.destroy();
    this.#prompt = null;
    this.#editor.destroy();
    this.#pane.destroy();
  }

  /**
   * Tells whether the pane shows the start prompt alone: the `wizard` option is on, the layout is
   * empty, the pivot is off (with it on, the switch must stay to turn it off), and the user did not
   * pick "Start from scratch".
   *
   * @returns {boolean}
   */
  #isStart(): boolean {
    const { controller, wizard, ownTab } = this.#ctx;

    // In a sheet tab of its own the view is always on, and there is no switch to keep in reach.
    if (!wizard || this.#builtByHand || (controller.isPivotOn() && !ownTab)) {
      return false;
    }

    const { rows, columns, values } = controller.getConfig();

    return rows.length + columns.length + values.length === 0;
  }

  /**
   * Shows the state of the pivot, the collapse, and the start state on the pane.
   */
  #renderHeader(): void {
    const start = this.#isStart();

    this.#pane.update({ on: this.#ctx.controller.isPivotOn(), collapsed: this.#state.collapsed, start });
    this.#start.hidden = !start;

    if (start && !this.#prompt) {
      this.#prompt = createStartPrompt(this.#ctx, {
        layout: 'block',
        onGuide: () => this.#ctx.startWizard(),
        onScratch: () => this.#startFromScratch(),
      });
      this.#start.appendChild(this.#prompt.root);
    } else if (!start && this.#prompt) {
      this.#prompt.destroy();
      this.#prompt = null;
    }
  }

  /**
   * "Start from scratch": the field list shows until the pane is built again, and the focus goes to
   * the switch, since the button that held it is gone.
   */
  #startFromScratch(): void {
    this.#builtByHand = true;
    this.#renderHeader();
    (this.#pane.switch ?? this.#firstControl())?.focus();
  }

  /**
   * The Pivot switch: shows the pivot view or the source rows.
   */
  #togglePivot(): void {
    togglePivotView(this.#ctx);
  }

  /**
   * Reset: clears the layout and the filters, with the pivot on or off.
   */
  #reset(): void {
    resetLayout(this.#ctx.controller);
    this.#ctx.announce(this.#ctx.labels.announce.reset());
  }

  /**
   * Builds the items of the More menu: the global pivot options.
   *
   * @returns {PivotMenuItem[]}
   */
  #moreItems(): PivotMenuItem[] {
    const { controller, labels } = this.#ctx;

    return moreItems({
      config: controller.getConfig(),
      fields: controller.getFields(),
      labels,
      change: partial => applyChange(controller, partial),
    });
  }

  /**
   * Collapses the pane to its strip, or expands it. The state outlives the mount.
   */
  #toggleCollapsed(): void {
    this.#state.collapsed = !this.#state.collapsed;
    this.#renderHeader();
  }

  /**
   * Applies an edit of the field list and announces what it did.
   *
   * @param {PivotConfig} next The config after the edit.
   */
  #change(next: PivotConfig): void {
    const { controller, labels } = this.#ctx;
    const previous = controller.getConfig();
    const previousFields = controller.getFields();
    const { rows, columns, values, totals, dateGroups } = next;

    // `totals` carries a field's "Subtotals" pick from a Rows or Columns pill, `dateGroups` a
    // "Group by" pick or an automatic grouping.
    applyChange(controller, {
      rows, columns, values, ...(totals && { totals }), ...(dateGroups && { dateGroups }),
    });

    // A grouping adds and removes fields, so the labels come from the fields of both configs.
    const message = describeChange(
      labels, previous, controller.getConfig(), [...controller.getFields(), ...previousFields]
    );

    if (message !== null) {
      this.#ctx.announce(message);
    }
  }

  /**
   * Clears the filter of one field.
   *
   * @param {string} field The field.
   */
  #clearFilter(field: string): void {
    const { controller, labels } = this.#ctx;

    controller.clearFilter(field);
    this.#ctx.announce(labels.announce.filterCleared(fieldLabel(field, controller.getFields())));
  }

  /**
   * Clears every filter.
   */
  #clearAllFilters(): void {
    this.#ctx.controller.clearAllFilters();
    this.#ctx.announce(this.#ctx.labels.announce.filtersCleared());
  }

  /**
   * Opens the filter of a field (the value checklist for a grouped date field, else the source
   * grid's filter menu). The checklist hands the focus back as the menu's close does.
   *
   * @param {string} field The field.
   * @param {HTMLElement} anchor The element the filter opens at.
   */
  #openFilter(field: string, anchor: HTMLElement): void {
    openFieldFilter(this.#ctx, field, anchor, {
      restoreFocus: () => {
        if (anchor.isConnected) {
          anchor.focus();
        }

        this.#onFilterClosed();
      },
    });
  }

  /**
   * The filter UI closed: the focus goes back to what opened it, when it fell to the body.
   */
  #onFilterClosed = (): void => {
    this.#editor.restoreFocus();
  };

  /**
   * The config changed. A date grouping adds and removes fields, so the field list follows too.
   */
  #onConfigChange = (): void => {
    const { controller } = this.#ctx;

    this.#editor.update({ fields: controller.getFields(), config: controller.getConfig() });
    this.#renderHeader();
  };

  /**
   * The pivot view was shown or hidden.
   */
  #onToggle = (): void => {
    this.#renderHeader();
  };

  /**
   * The filters changed.
   */
  #onFilterChange = (): void => {
    this.#editor.update({ filters: this.#ctx.controller.getFilteredFields() });
  };
}

/**
 * Mounts the field pane in the `end` layout slot of the source grid.
 *
 * @param {PivotUiContext} ctx The context of the fields UI.
 * @param {FieldsUiState} state The state that outlives the mount.
 * @returns {FieldsUi}
 */
export function createSidebar(ctx: PivotUiContext, state: FieldsUiState): FieldsUi {
  return new Sidebar(ctx, state);
}
