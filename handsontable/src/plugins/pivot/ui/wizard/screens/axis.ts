import { createButton } from '../../../../../utils/ui/controls/button';
import { DATE_UNITS, type DateUnit } from '../../../engine';
import type { AxisZone } from '../../common/actions';
import { fieldLabel } from '../../common/labels';
import { addLevel, axisLevels, pickAxis, removeLevel, setDateUnits, type WizardState } from '../model';
import { suggestColumns, suggestRows } from '../suggest';
import { cardList, el, levelHead, linkButton, type RenderScreen, type ScreenHandlers, type ScreenView } from './common';

/**
 * "Show dates by: Year · Quarter · Month · Day" under a picked date card: one toggle per unit, the
 * grouped ones pressed. Pressing none shows each date.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {object} place The zone, the level, and the date field's key.
 * @returns {HTMLElement}
 */
function dateUnitsLine(
  view: ScreenView, handlers: ScreenHandlers, place: { zone: AxisZone; level: number; key: string },
): HTMLElement {
  const { state, words } = view;
  const { zone, level, key } = place;
  const units = state.draft.dateGroups?.[key] ?? [];
  const line = el(view, 'div', 'date-units');
  const id = `${zone}:${level}:dates`;
  const label = el(view, 'span', 'date-units-label', `${words.showDatesBy}:`);
  // The toggles wrap as one group: on a narrow line they move below the label together, never one alone.
  const toggles = el(view, 'span', 'date-unit-list');

  label.id = view.id(id.replace(/:/g, '-'));
  line.setAttribute('role', 'group');
  line.setAttribute('aria-labelledby', label.id);
  line.append(label, toggles);

  DATE_UNITS.forEach((unit) => {
    const pressed = units.includes(unit);
    const next: DateUnit[] = pressed ? units.filter(u => u !== unit) : [...units, unit];
    const toggle = view.own(createButton({
      ...view.ui.ui, label: words.dateUnit(unit), className: 'ht-pivot-wizard__date-unit',
    }));

    toggle.control.dataset.focus = `${id}:${unit}`;
    toggle.control.dataset.unit = unit;
    toggle.setPressed(pressed);
    toggle.onActivate(() => handlers.set(setDateUnits(state, zone, level, next)));
    toggles.appendChild(toggle.element);
  });

  return line;
}

/**
 * Returns the keys of the levels of one axis.
 *
 * @param {WizardState} state The state.
 * @param {AxisZone} zone The axis.
 * @returns {string[]}
 */
function usedKeys(state: WizardState, zone: AxisZone): string[] {
  return axisLevels(state.draft, zone).map(level => level.key);
}

/**
 * Builds the section of one level: its heading (from the second level), the cards, and the date units.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {AxisZone} zone The axis.
 * @param {number} level The level.
 * @returns {HTMLElement}
 */
function levelSection(view: ScreenView, handlers: ScreenHandlers, zone: AxisZone, level: number): HTMLElement {
  const { state, ctx, words } = view;
  const picked = usedKeys(state, zone);
  const section = el(view, 'section', 'level');
  const others = picked.filter((_, i) => i !== level);
  const used = zone === 'columns' ? [...usedKeys(state, 'rows'), ...others] : others;
  const suggest = zone === 'rows' ? suggestRows : suggestColumns;
  const key = picked[level];

  section.dataset.level = String(level);

  if (level > 0) {
    const title = key === undefined ? words.thenBy : words.thenByField(fieldLabel(key, ctx.fields));

    section.appendChild(levelHead(view, title, `${zone}:${level}:remove`, () => {
      handlers.set(key === undefined ? { ...state, adding: null } : removeLevel(state, zone, level));
    }));
  }

  section.appendChild(cardList(view, handlers, {
    id: `${zone}:${level}`,
    label: level === 0 ? words.stepName(zone) : words.thenBy,
    choices: suggest(ctx.fields, view.count, used),
    pressed: key ?? null,
    onPick: k => handlers.set(pickAxis(state, ctx, zone, level, k)),
  }));

  if (key !== undefined && ctx.fields.find(f => f.key === key)?.kind === 'date') {
    section.appendChild(dateUnitsLine(view, handlers, { zone, level, key }));
  }

  return section;
}

/**
 * Renders one axis step: a card list per level, and Split it further.
 *
 * @param {HTMLElement} root The element to fill.
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {AxisZone} zone The axis.
 */
function renderAxis(root: HTMLElement, view: ScreenView, handlers: ScreenHandlers, zone: AxisZone): void {
  const { state, words } = view;
  const picked = usedKeys(state, zone);
  const levels = Math.max(1, picked.length + (state.adding === zone ? 1 : 0));
  const sections = Array.from({ length: levels }, (_, level) => levelSection(view, handlers, zone, level));
  const actions = el(view, 'div', 'actions');

  if (picked.length > 0 && state.adding !== zone) {
    actions.appendChild(linkButton(view, {
      part: 'split',
      text: words.splitFurther,
      focusKey: `${zone}:split`,
      onClick: () => handlers.set(addLevel(state, zone)),
    }).element);
  }

  root.replaceChildren(...sections, actions);
}

/**
 * Step 1, down the side: a card list per level, and Split it further; a click on the picked card
 * deselects it. A picked date gets the "Show dates by" toggles (a grouped date is one level).
 *
 * @param {HTMLElement} root The element to fill.
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 */
export const renderRows: RenderScreen = (root, view, handlers) => renderAxis(root, view, handlers, 'rows');

/**
 * Step 2, across the top: like step 1, without the side's fields.
 *
 * @param {HTMLElement} root The element to fill.
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 */
export const renderColumns: RenderScreen = (root, view, handlers) => renderAxis(root, view, handlers, 'columns');
