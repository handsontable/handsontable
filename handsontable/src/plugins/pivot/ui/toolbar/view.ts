import { createButton } from '../../../../utils/ui/controls/button';
import type { FieldDescriptor, PivotConfig } from '../../engine';
import type { SwapBlock, Zone } from '../common/actions';
import { createIconButton, createSwapButton, createZoneLabel, setSwapButtonState } from '../common/controls';
import { fieldLabel, filterChipLabel, valueChipLabels } from '../common/labels';
import { createPill } from '../common/pill';
import { createStartPrompt } from '../common/startPrompt';
import { createPivotSwitch } from '../common/switch';
import type { PivotUiContext } from '../context';

const BLOCK = 'ht-pivot-toolbar';

/**
 * On a zone's pill list while it holds more pills than fit and is not scrolled to its end: the list
 * fades out at its bottom edge.
 */
export const MORE_ATTRIBUTE = 'data-ht-more';

/**
 * How many pills a zone shows before it scrolls (`_pivot-toolbar.scss` sizes the list for it).
 */
const VISIBLE_PILLS = 4;

/**
 * The zones in the bar, in the field pane's order.
 */
const ZONES: readonly Zone[] = ['filters', 'columns', 'rows', 'values'];

/**
 * What the bar shows.
 */
export interface ToolbarState {
  /**
   * Whether the pivot view is shown.
   */
  on: boolean;
  /**
   * The layout.
   */
  config: PivotConfig;
  /**
   * The fields of the source data.
   */
  fields: FieldDescriptor[];
  /**
   * The filtered fields with the summary of their filter.
   */
  filters: { field: string; summary: string }[];
  /**
   * Why the swap button is disabled (`swapAxesBlock`), or `null`.
   */
  swapBlock: SwapBlock;
  /**
   * The start state: the bar shows only the start prompt.
   */
  start: boolean;
}

/**
 * What the controls of the bar call. `keyboard` is `true` when the control was activated without a
 * pointer, so the menu it opens selects its first item.
 */
export interface ToolbarHandlers {
  /**
   * The Pivot switch.
   */
  toggle(): void;
  /**
   * The swap button in the Rows header.
   */
  swap(): void;
  /**
   * A zone's add button.
   */
  openAdd(zone: Zone, anchor: HTMLElement, keyboard: boolean): void;
  /**
   * A pill's label: Values open the aggregation list, Filters the filter, Rows and Columns their
   * Subtotals menu.
   */
  clickChip(zone: Zone, key: string, anchor: HTMLElement, keyboard: boolean): void;
  /**
   * A pill's remove button: takes the field out of that zone, or clears that filter.
   */
  removeChip(zone: Zone, key: string): void;
  /**
   * The Reset button: empties the layout and clears every filter.
   */
  reset(): void;
  /**
   * The More button after Reset: opens the global pivot options.
   */
  openMore(anchor: HTMLElement, keyboard: boolean): void;
  /**
   * The start prompt's "Guide me".
   */
  guide(): void;
  /**
   * The start prompt's "Start from scratch".
   */
  scratch(): void;
}

/**
 * What one render shares between its parts.
 */
interface RenderScope {
  ctx: PivotUiContext;
  state: ToolbarState;
  handlers: ToolbarHandlers;
  /**
   * Removes a listener or destroys a control of this render.
   */
  cleanups: (() => void)[];
}

/**
 * Tells whether an activation came from the keyboard (or from code): a pointer click counts its clicks.
 *
 * @param {Event} event The `click` event.
 * @returns {boolean}
 */
function isKeyboard(event: Event): boolean {
  return (event as MouseEvent).detail === 0;
}

/**
 * Creates a `div` with a class.
 *
 * @param {PivotUiContext} ctx The context of the fields UI.
 * @param {string} className The class name.
 * @returns {HTMLDivElement}
 */
function div(ctx: PivotUiContext, className: string): HTMLDivElement {
  const el = ctx.ui.rootDocument.createElement('div');

  el.className = className;

  return el;
}

/**
 * Renders the start prompt, the only content of the bar in the start state.
 *
 * @param {RenderScope} scope The render scope.
 * @returns {HTMLElement}
 */
function renderStart(scope: RenderScope): HTMLElement {
  const { ctx, handlers, cleanups } = scope;
  const wrapper = div(ctx, `${BLOCK}__start`);
  const prompt = createStartPrompt(ctx, {
    layout: 'row',
    onGuide: () => handlers.guide(),
    onScratch: () => handlers.scratch(),
  });

  prompt.guide.dataset.focusId = 'guide';
  prompt.scratch.dataset.focusId = 'scratch';
  wrapper.appendChild(prompt.root);
  cleanups.push(() => prompt.destroy());

  return wrapper;
}

/**
 * Renders one pill: its label opens the pill's menu or filter, its remove button takes it out.
 *
 * @param {RenderScope} scope The render scope.
 * @param {Zone} zone The zone of the pill.
 * @param {{ key: string, text: string }} chip The key of the pill in its zone, and its text.
 * @returns {HTMLElement}
 */
function renderPill(scope: RenderScope, zone: Zone, chip: { key: string; text: string }): HTMLElement {
  const { ctx, handlers, cleanups } = scope;
  const draggable = zone !== 'filters';
  const pill = createPill(ctx, { text: chip.text, draggable, removable: true });
  const { label, remove } = pill;

  label.dataset.key = chip.key;
  // A long label ends in an ellipsis; the tooltip shows it whole.
  label.title = chip.text;
  label.dataset.focusId = `chip:${zone}:${chip.key}`;
  cleanups.push(
    ctx.eventManager.addEventListener(label, 'click', (event) => {
      handlers.clickChip(zone, chip.key, label, isKeyboard(event));
    }),
    // Delete on a pill removes it, as its remove button does.
    ctx.eventManager.addEventListener<KeyboardEvent>(label, 'keydown', (event) => {
      if (event.key === 'Delete') {
        event.preventDefault();
        handlers.removeChip(zone, chip.key);
      }
    }),
    () => pill.destroy(),
  );

  if (remove) {
    remove.dataset.focusId = `remove:${zone}:${chip.key}`;
    // The pills reflow after a removal, so the second click of a double-click lands on the next
    // pill's remove button; only a single click (or a key press, detail 0) removes.
    cleanups.push(ctx.eventManager.addEventListener<MouseEvent>(remove, 'click', (event) => {
      if (event.detail <= 1) {
        handlers.removeChip(zone, chip.key);
      }
    }));
  }

  // Rows, Columns, and Values pills drag by their label (`chipDrag.ts`); filter pills do not.
  if (draggable) {
    pill.root.dataset.chip = `${zone}:${chip.key}`;
    label.dataset.dragHandle = '';

    if (ctx.ui.ariaTags) {
      label.setAttribute('aria-haspopup', 'menu');
    }
  }

  return pill.root;
}

/**
 * Returns the pills of a zone: their keys in the zone and their texts.
 *
 * @param {ToolbarState} state What the bar shows.
 * @param {Zone} zone The zone.
 * @returns {Array}
 */
function chipsOf(state: ToolbarState, zone: Zone): { key: string; text: string }[] {
  const { config, fields } = state;

  if (zone === 'filters') {
    return state.filters.map(filter => ({ key: filter.field, text: filterChipLabel(filter, fields) }));
  }

  if (zone === 'values') {
    return valueChipLabels(config.values, fields).map((text, index) => ({ key: String(index), text }));
  }

  return config[zone].map(key => ({ key, text: fieldLabel(key, fields) }));
}

/**
 * Renders the header of a zone: its icon and name, the swap button (Rows), and its add button.
 *
 * @param {RenderScope} scope The render scope.
 * @param {Zone} zone The zone.
 * @returns {HTMLElement}
 */
function renderZoneHeader(scope: RenderScope, zone: Zone): HTMLElement {
  const { ctx, state, handlers, cleanups } = scope;
  const { config, fields } = state;
  const header = div(ctx, `${BLOCK}__zone-header`);
  const isAxis = zone === 'rows' || zone === 'columns';

  header.appendChild(createZoneLabel(ctx, zone, ctx.labels.zone(zone), `${BLOCK}__label`));

  // Swap rows and columns sits in the Rows header, as in the field pane.
  if (zone === 'rows') {
    const swap = createSwapButton(ctx, { onSwap: () => handlers.swap(), className: `${BLOCK}__swap` });

    swap.control.dataset.focusId = 'swap';
    setSwapButtonState(ctx, swap.control, state.swapBlock);
    header.appendChild(swap.element);
    cleanups.push(() => swap.destroy());
  }

  // An axis that holds every field has nothing to add.
  if (!isAxis || fields.some(field => !config[zone].includes(field.key))) {
    const add = createIconButton(ctx, {
      icon: 'plus', label: ctx.labels.addFieldButton(zone), className: `${BLOCK}__add`,
    });

    add.control.dataset.focusId = `add:${zone}`;
    // The insertion line of an empty zone goes under the header that holds this button.
    add.control.dataset.dropEnd = '';

    if (ctx.ui.ariaTags) {
      add.control.setAttribute('aria-haspopup', 'menu');
    }

    add.onActivate(event => handlers.openAdd(zone, add.control, isKeyboard(event)));
    header.appendChild(add.element);
    cleanups.push(() => add.destroy());
  }

  return header;
}

/**
 * Renders a zone: a fixed-width column, its header over its stacked pills, or over the "Drag fields here"
 * hint while the zone is empty.
 *
 * @param {RenderScope} scope The render scope.
 * @param {Zone} zone The zone.
 * @returns {HTMLElement}
 */
function renderZone(scope: RenderScope, zone: Zone): HTMLElement {
  const { ctx, state, cleanups } = scope;
  const group = div(ctx, `${BLOCK}__zone`);
  const list = div(ctx, `${BLOCK}__chips`);
  const chips = chipsOf(state, zone);

  group.dataset.zone = zone;
  // Pills stack: drop slots go by the Y midpoint, and the insertion line is horizontal.
  group.dataset.zoneDirection = 'column';

  if (ctx.ui.ariaTags) {
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', ctx.labels.zone(zone));
  }

  chips.forEach(chip => list.appendChild(renderPill(scope, zone, chip)));

  // An empty zone says where fields go, as in the field pane: plain text in the place of the first
  // pill. The insertion line of an empty zone stays under the header (the add button's `dropEnd`).
  if (chips.length === 0) {
    const hint = ctx.ui.rootDocument.createElement('span');

    hint.className = `${BLOCK}__hint ht-pivot-drop-hint`;
    hint.textContent = ctx.labels.dropHint;
    list.appendChild(hint);
  }

  group.append(renderZoneHeader(scope, zone), list);

  // More pills than fit scroll: a bottom fade says so, until the list is scrolled to its end.
  if (chips.length > VISIBLE_PILLS) {
    list.setAttribute(MORE_ATTRIBUTE, '');
    cleanups.push(ctx.eventManager.addEventListener(list, 'scroll', () => {
      list.toggleAttribute(MORE_ATTRIBUTE, list.scrollTop + list.clientHeight < list.scrollHeight - 1);
    }));
  }

  return group;
}

/**
 * Renders the actions at the end of the bar: Reset, then More.
 *
 * @param {RenderScope} scope The render scope.
 * @returns {HTMLElement}
 */
function renderActions(scope: RenderScope): HTMLElement {
  const { ctx, handlers, cleanups } = scope;
  const actions = div(ctx, `${BLOCK}__actions`);
  const reset = createButton({ ...ctx.ui, label: ctx.labels.reset, className: `${BLOCK}__reset` });
  const more = createIconButton(ctx, {
    icon: 'more', label: ctx.labels.moreOptions, className: `${BLOCK}__more`, tooltip: true,
  });

  reset.control.dataset.focusId = 'reset';
  reset.onActivate(() => handlers.reset());
  more.control.dataset.focusId = 'more';

  if (ctx.ui.ariaTags) {
    more.control.setAttribute('aria-haspopup', 'menu');
  }

  more.onActivate(event => handlers.openMore(more.control, isKeyboard(event)));
  actions.append(reset.element, more.element);
  cleanups.push(() => reset.destroy(), () => more.destroy());

  return actions;
}

/**
 * Renders the bar into `root`, in place of its previous content: the Pivot switch, the four zones as
 * fixed-width columns (a header with the zone's icon, name, and add button over the stacked pills),
 * and the actions (Reset, More). In the start state, only the start prompt. Every control stays
 * enabled while the pivot is off: the first change turns it on.
 *
 * Every render builds new controls. The caller runs the returned function before the next render and
 * on its own teardown: it destroys the controls of this render and removes their listeners.
 *
 * @param {PivotUiContext} ctx The context of the fields UI.
 * @param {HTMLElement} root The bar.
 * @param {ToolbarState} state What the bar shows.
 * @param {ToolbarHandlers} handlers What the controls call.
 * @returns {Function} Destroys the controls of this render.
 */
export function renderToolbar(
  ctx: PivotUiContext, root: HTMLElement, state: ToolbarState, handlers: ToolbarHandlers,
): () => void {
  const cleanups: (() => void)[] = [];
  const scope: RenderScope = { ctx, state, handlers, cleanups };

  root.toggleAttribute('data-ht-start', state.start);

  if (state.start) {
    root.replaceChildren(renderStart(scope));
  } else {
    const zones = div(ctx, `${BLOCK}__zones`);
    const content: HTMLElement[] = [zones, renderActions(scope)];

    // A pivot in a sheet tab of its own has no source rows to switch back to.
    if (!ctx.ownTab) {
      const toggle = createPivotSwitch(ctx, {
        on: state.on, onToggle: () => handlers.toggle(), className: `${BLOCK}__switch`,
      });

      toggle.element.dataset.focusId = 'switch';
      cleanups.push(() => toggle.destroy());
      content.unshift(toggle.element);
    }

    ZONES.forEach(zone => zones.appendChild(renderZone(scope, zone)));
    root.replaceChildren(...content);
  }

  return () => {
    cleanups.splice(0).forEach(cleanup => cleanup());
  };
}
