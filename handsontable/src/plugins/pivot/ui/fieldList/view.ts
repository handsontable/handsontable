import { localeLowerCase } from '../../../../helpers/string';
import { createButton } from '../../../../utils/ui/controls/button';
import { createCheckbox } from '../../../../utils/ui/controls/checkbox';
import type { FieldDescriptor, PivotConfig } from '../../engine';
import { isFieldUsed } from '../common/actions';
import type { SwapBlock, Zone } from '../common/actions';
import { createIcon, createSwapButton, createZoneLabel, setSwapButtonState, ZONE_ICONS } from '../common/controls';
import { fieldLabel, filterChipLabel, valueChipLabels } from '../common/labels';
import { createPill } from '../common/pill';
import type { PivotUiContext } from '../context';

const BLOCK = 'ht-pivot-field-list';

/**
 * The class of the element that holds a zone's pills. The editor finds the pills through it.
 */
export const CHIPS_CLASS = `${BLOCK}__chips`;

/**
 * The class of the swap button at the end of the Rows header.
 */
export const SWAP_CLASS = `${BLOCK}__swap`;

/**
 * Everything the view renders from. The editor owns this state.
 */
export interface ViewState {
  /**
   * The fields of the pivot, the added date units included.
   */
  fields: FieldDescriptor[];
  /**
   * The config the zones and the checkboxes show.
   */
  config: PivotConfig;
  /**
   * The active filters: they fill the Filters zone and mark their field rows with a funnel.
   */
  filters: { field: string; summary: string }[];
  /**
   * Whether the Filters zone shows.
   */
  showFilters: boolean;
  /**
   * Shows "Clear all filters" in the Filters zone header while any filter is active.
   */
  canClearAllFilters: boolean;
  /**
   * Why the swap button is disabled (`swapAxesBlock`), or `null`.
   */
  swapBlock: SwapBlock;
  /**
   * The text of the search box.
   */
  query: string;
  /**
   * The focus id (`field:<key>`, `date:<date>`) of the checkbox that holds the list's single tab stop.
   */
  active: string | null;
}

/**
 * Removes what one render added: the listeners of its controls.
 */
export type Dispose = () => void;

/**
 * A grouped date's heading with its fields.
 */
export interface DateListEntry {
  kind: 'date';
  /**
   * The key of the date field.
   */
  date: string;
  /**
   * The date's own label.
   */
  label: string;
  /**
   * The fields of the date the list shows, coarse to fine.
   */
  fields: FieldDescriptor[];
}

/**
 * A row of the field list: a field, or a grouped date's heading with its fields (the added units and
 * the date field itself, coarse to fine) under it.
 */
export type ListEntry = { kind: 'field'; field: FieldDescriptor } | DateListEntry;

const ZONES: Zone[] = ['filters', 'columns', 'rows', 'values'];

/**
 * Returns the list's entries for `query`: each grouped date becomes one heading entry at its first
 * field, holding every field of the date. A query matching the heading (the date's own label) keeps
 * all of its fields; otherwise the heading stays with only the fields whose label matches, and goes
 * when none does. Matching is case-insensitive, on the full labels (`Years (Order date)`).
 *
 * @param {FieldDescriptor[]} fields The fields of the pivot.
 * @param {string} query The text of the search box.
 * @returns {ListEntry[]}
 */
export function listEntries(fields: FieldDescriptor[], query: string): ListEntry[] {
  const needle = localeLowerCase(query.trim());
  const matches = (label: string): boolean => !needle || localeLowerCase(label).includes(needle);
  const entries: ListEntry[] = [];
  const dates = new Map<string, DateListEntry>();

  fields.forEach((field) => {
    const date = field.group?.field;

    if (date === undefined) {
      entries.push({ kind: 'field', field });

      return;
    }

    let entry = dates.get(date);

    if (!entry) {
      const own = fields.find(f => f.key === date);

      entry = { kind: 'date', date, label: own?.group?.dateLabel ?? own?.label ?? date, fields: [] };
      dates.set(date, entry);
      entries.push(entry);
    }

    entry.fields.push(field);
  });

  return entries.flatMap((entry): ListEntry[] => {
    if (entry.kind === 'field') {
      return matches(entry.field.label) ? [entry] : [];
    }

    if (matches(entry.label)) {
      return [entry];
    }

    const shown = entry.fields.filter(f => matches(f.label));

    return shown.length > 0 ? [{ ...entry, fields: shown }] : [];
  });
}

/**
 * Returns the focus ids of the entries' checkboxes, in list order.
 *
 * @param {ListEntry[]} entries The entries of the list.
 * @returns {string[]}
 */
export function focusIds(entries: ListEntry[]): string[] {
  return entries.flatMap(entry => (entry.kind === 'field'
    ? [`field:${entry.field.key}`]
    : [`date:${entry.date}`, ...entry.fields.map(f => `field:${f.key}`)]));
}

/**
 * A no-op click listener that makes the field row's grip a tap target of its own. Chrome's touch
 * adjustment moves a touch that lands on a node which does not respond to clicks onto the nearest one
 * that does (the checkbox next to the grip), and the browser then reads `touch-action` (`pan-y`) from
 * there, so the drag turns into a scroll. With a listener the touch stays on the grip.
 */
const keepTouchOnGrip = (): void => {};

/**
 * What a render of the field rows needs besides the state.
 */
interface RowContext {
  ctx: PivotUiContext;
  state: ViewState;
  /**
   * The keys of the fields that have a filter.
   */
  filtered: Set<string>;
  /**
   * The focus id of the checkbox in the tab order.
   */
  active: string | undefined;
  /**
   * Collects what the render must remove later.
   */
  disposers: Dispose[];
}

/**
 * The parts of a row with a checkbox.
 */
interface CheckboxRow {
  row: HTMLElement;
  box: HTMLInputElement;
  name: HTMLElement;
}

/**
 * Creates a row that looks like a pill (`ht-pivot-pill`) with a checkbox of the shared UI layer,
 * whose visible label is the row's name.
 *
 * @param {RowContext} rows The render context.
 * @param {object} options The row's tag and class, the checkbox's text, state, and focus id.
 * @param {string} options.tagName The row's tag.
 * @param {string} options.className The row's own class.
 * @param {string} options.text The checkbox's visible label.
 * @param {boolean|'mixed'} options.checked The checkbox's state.
 * @param {string} options.focusId The checkbox's focus id.
 * @returns {CheckboxRow}
 */
function checkboxRow(rows: RowContext, options: {
  tagName: 'li' | 'div'; className: string; text: string; checked: boolean | 'mixed'; focusId: string;
}): CheckboxRow {
  const { ctx } = rows;
  const row = ctx.ui.rootDocument.createElement(options.tagName);
  const checkbox = createCheckbox({
    ...ctx.ui, label: options.text, checked: options.checked, className: `${BLOCK}__check`,
  });
  const name = checkbox.element.lastElementChild as HTMLElement;

  row.className = `ht-pivot-pill ${options.className}`;
  checkbox.control.tabIndex = options.focusId === rows.active ? 0 : -1;
  checkbox.control.dataset.focusId = options.focusId;
  name.classList.add(`${BLOCK}__name`);
  row.appendChild(checkbox.element);

  return { row, box: checkbox.control, name };
}

/**
 * Creates the type badge of a field kind: ABC, 123, or DATE.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {string} kind The field kind.
 * @returns {HTMLSpanElement}
 */
function badge(ctx: PivotUiContext, kind: FieldDescriptor['kind']): HTMLSpanElement {
  const el = ctx.ui.rootDocument.createElement('span');

  el.className = `${BLOCK}__badge`;
  el.textContent = ctx.labels.kindBadge(kind);

  return el;
}

/**
 * Creates a field row: grip, checkbox with the name, funnel while filtered, type badge. A field of a
 * grouped date (`inDate`) shows its short unit name ("Years") and no badge (its date's heading
 * carries DATE), and its checkbox keeps the full label (`Years (Order date)`) as its accessible
 * name, since a screen reader does not see the indent.
 *
 * @param {RowContext} rows The render context.
 * @param {FieldDescriptor} field The field.
 * @param {boolean} inDate Whether the row is under a grouped date's heading.
 * @returns {HTMLElement}
 */
function fieldRow(rows: RowContext, field: FieldDescriptor, inDate: boolean): HTMLElement {
  const { ctx, state } = rows;
  const unit = inDate ? field.group?.unit : undefined;
  const { row, box, name } = checkboxRow(rows, {
    tagName: 'li',
    className: `${BLOCK}__field`,
    text: unit ? ctx.labels.dateUnit(unit) : field.label,
    checked: isFieldUsed(state.config, field.key),
    focusId: `field:${field.key}`,
  });
  const grip = createIcon(ctx, 'grip', { className: `ht-pivot-pill__grip ${BLOCK}__grip` });

  row.dataset.field = field.key;
  row.dataset.drag = '';
  rows.disposers.push(ctx.eventManager.addEventListener(grip, 'click', keepTouchOnGrip));
  row.prepend(grip);

  if (unit) {
    box.setAttribute('aria-label', field.label);
    name.title = field.label;
  }

  if (rows.filtered.has(field.key)) {
    const funnel = createIcon(ctx, ZONE_ICONS.filters, { className: `${BLOCK}__filtered` });

    funnel.title = ctx.labels.view.filtered;
    row.appendChild(funnel);
  }

  if (!inDate) {
    row.appendChild(badge(ctx, field.kind));
  }

  return row;
}

/**
 * Creates a grouped date: one list item with the date's heading row (its own label, DATE, a
 * checkbox; not a field, so no grip and no drag; `data-date-group`) and a nested list of its fields,
 * indented and named after the date. The heading is checked while every field of the date is used,
 * mixed while some are.
 *
 * @param {RowContext} rows The render context.
 * @param {DateListEntry} entry The date's entry.
 * @returns {HTMLElement}
 */
function dateEntry(rows: RowContext, entry: DateListEntry): HTMLElement {
  const { ctx, state } = rows;
  const { rootDocument } = ctx.ui;
  const item = rootDocument.createElement('li');
  // Over all of the date's fields, not only the ones a search shows.
  const ofDate = state.fields.filter(f => f.group?.field === entry.date);
  const used = ofDate.filter(f => isFieldUsed(state.config, f.key)).length;
  const { row } = checkboxRow(rows, {
    tagName: 'div',
    className: `${BLOCK}__date-heading`,
    text: entry.label,
    // Some fields used, not all: mixed (the native state reads as `aria-checked="mixed"`).
    checked: used === ofDate.length || (used > 0 && 'mixed'),
    focusId: `date:${entry.date}`,
  });
  // Keeps the heading's checkbox in line with the fields' checkboxes, which follow a grip.
  const space = createIcon(ctx, 'grip', { className: `${BLOCK}__grip-space` });
  const list = rootDocument.createElement('ul');

  item.className = `${BLOCK}__date`;
  row.dataset.dateGroup = entry.date;
  row.prepend(space);
  row.appendChild(badge(ctx, 'date'));
  list.className = `${BLOCK}__date-fields`;
  list.setAttribute('aria-label', entry.label);
  entry.fields.forEach(field => list.appendChild(fieldRow(rows, field, true)));
  item.append(row, list);

  return item;
}

/**
 * Renders the field rows into `container`, replacing its content with one list. Each row is a list
 * item that looks like a pill: a grip (every field can be dragged), a checkbox with the field
 * label, a funnel while the field is filtered, and a type badge. A grouped date shows a heading row
 * over its fields (`dateEntry`). Only one checkbox is in the tab order. A search that leaves no rows
 * shows "No fields match" in place of the list.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {HTMLElement} container The element that holds the list.
 * @param {ViewState} state The state to render.
 * @returns {Function[]} What to call before the next render.
 */
export function renderFields(ctx: PivotUiContext, container: HTMLElement, state: ViewState): Dispose[] {
  const { rootDocument } = ctx.ui;
  const entries = listEntries(state.fields, state.query);
  const ids = focusIds(entries);

  if (entries.length === 0 && state.fields.length > 0) {
    const empty = rootDocument.createElement('p');

    empty.className = `${BLOCK}__empty`;
    empty.textContent = ctx.labels.view.noMatch;
    container.replaceChildren(empty);

    return [];
  }

  const list = rootDocument.createElement('ul');
  const rows: RowContext = {
    ctx,
    state,
    filtered: new Set(state.filters.map(f => f.field)),
    active: state.active !== null && ids.includes(state.active) ? state.active : ids[0],
    disposers: [],
  };

  list.className = `${BLOCK}__list`;
  list.setAttribute('aria-label', ctx.labels.view.fields);
  entries.forEach((entry) => {
    list.appendChild(entry.kind === 'field' ? fieldRow(rows, entry.field, false) : dateEntry(rows, entry));
  });
  container.replaceChildren(list);

  return rows.disposers;
}

/**
 * Returns the key and the text of every pill of a zone.
 *
 * @param {string} zone The zone.
 * @param {ViewState} state The state to render.
 * @returns {Array<{ key: string, text: string }>}
 */
function chipsFor(zone: Zone, state: ViewState): { key: string; text: string }[] {
  const { config, fields } = state;

  if (zone === 'filters') {
    return state.filters.map(f => ({ key: f.field, text: filterChipLabel(f, fields) }));
  }

  if (zone === 'rows' || zone === 'columns') {
    return config[zone].map(k => ({ key: k, text: fieldLabel(k, fields) }));
  }

  return valueChipLabels(config.values, fields).map((text, i) => ({ key: String(i), text }));
}

/**
 * Creates one pill of a zone: the shared pill with the focus ids and actions the editor reads. A
 * pill of a config zone carries `data-chip` and `data-drag`; a filter pill cannot be dragged.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {string} zone The zone.
 * @param {{ key: string, text: string }} chip The pill's key and text.
 * @returns {HTMLElement}
 */
function zonePill(ctx: PivotUiContext, zone: Zone, chip: { key: string; text: string }): HTMLElement {
  const draggable = zone !== 'filters';
  const { root, label, remove } = createPill(ctx, { text: chip.text, draggable, removable: true });

  label.dataset.focusId = `chip:${zone}:${chip.key}`;
  label.dataset.action = 'chip';
  // The text truncates; the title shows the full label on hover.
  label.title = chip.text;

  // Values open the aggregation list, Rows and Columns their field menu; Filters open the filter.
  if (draggable && ctx.ui.ariaTags) {
    label.setAttribute('aria-haspopup', 'menu');
  }

  if (remove) {
    remove.dataset.focusId = `remove:${zone}:${chip.key}`;
    remove.dataset.action = 'remove';
  }

  root.dataset.key = chip.key;

  if (ctx.ui.ariaTags) {
    root.setAttribute('role', 'listitem');
  }

  if (draggable) {
    root.dataset.chip = '';
    root.dataset.drag = '';
  }

  return root;
}

/**
 * Creates the header of a zone: its label, then the swap button (Rows) or "Clear all filters"
 * (Filters, while a filter is active).
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {string} zone The zone.
 * @param {ViewState} state The state to render.
 * @param {Function} onSwap Called when the swap button is activated.
 * @param {Function[]} disposers Collects what the render must remove later.
 * @returns {HTMLElement}
 */
function zoneHeader(
  ctx: PivotUiContext, zone: Zone, state: ViewState, onSwap: () => void, disposers: Dispose[],
): HTMLElement {
  const header = ctx.ui.rootDocument.createElement('div');

  header.className = `${BLOCK}__zone-header`;
  header.appendChild(createZoneLabel(ctx, zone, ctx.labels.zone(zone), `${BLOCK}__zone-label`));

  // The swap sits at the end of the Rows header, right under the Columns zone.
  if (zone === 'rows') {
    const swap = createSwapButton(ctx, { onSwap, className: SWAP_CLASS });

    swap.control.dataset.focusId = 'swap';
    setSwapButtonState(ctx, swap.control, state.swapBlock);
    header.appendChild(swap.element);
    disposers.push(() => swap.destroy());
  }

  if (zone === 'filters' && state.canClearAllFilters && state.filters.length > 0) {
    const clear = createButton({
      ...ctx.ui, label: ctx.labels.clearAllFilters, className: `${BLOCK}__clear-filters`,
    });

    clear.control.dataset.focusId = 'clear-filters';
    clear.control.dataset.action = 'clear-filters';
    header.appendChild(clear.element);
  }

  return header;
}

/**
 * Renders the four zones (Filters only when `showFilters`) into `container`, replacing its content.
 * Each pill is the shared pill (grip, label, remove button). The Filters header holds "Clear all
 * filters" while a filter is active; the Rows header ends with the swap button, which calls `onSwap`.
 * An empty zone shows the drop hint.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {HTMLElement} container The element that holds the zones.
 * @param {ViewState} state The state to render.
 * @param {Function} onSwap Called when the swap button is activated.
 * @returns {Function[]} What to call before the next render.
 */
export function renderZones(
  ctx: PivotUiContext, container: HTMLElement, state: ViewState, onSwap: () => void,
): Dispose[] {
  const { rootDocument, ariaTags } = ctx.ui;
  const disposers: Dispose[] = [];

  container.replaceChildren(...ZONES.filter(z => z !== 'filters' || state.showFilters).map((zone) => {
    const section = rootDocument.createElement('div');
    const list = rootDocument.createElement('div');
    const chips = chipsFor(zone, state);

    section.className = `${BLOCK}__zone`;
    section.dataset.zone = zone;
    section.setAttribute('aria-label', ctx.labels.zone(zone));
    list.className = CHIPS_CLASS;
    chips.forEach(chip => list.appendChild(zonePill(ctx, zone, chip)));

    if (ariaTags) {
      section.setAttribute('role', 'group');
    }

    if (chips.length === 0) {
      const hint = rootDocument.createElement('span');

      hint.className = `${BLOCK}__hint ht-pivot-drop-hint`;
      hint.textContent = ctx.labels.dropHint;
      // The insertion line of an empty zone goes before the hint.
      hint.dataset.dropEnd = '';
      list.appendChild(hint);
    } else if (ariaTags) {
      list.setAttribute('role', 'list');
    }

    section.append(zoneHeader(ctx, zone, state, onSwap, disposers), list);

    return section;
  }));

  return disposers;
}
