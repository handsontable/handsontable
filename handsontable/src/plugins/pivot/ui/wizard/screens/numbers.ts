import { createRadioGroup } from '../../../../../utils/ui/controls/radioGroup';
import { valueLabel, type Aggregation, type ValueSpec } from '../../../engine';
import { fieldLabel } from '../../common/labels';
import { addNumber, pickNumber, pickOrders, removeNumber, setHow, setShowIt } from '../model';
import { suggestNumbers } from '../suggest';
import { SHOW_IT_TYPES, howChoices, showItChoices, type ShowItType } from '../words';
import { card, cardList, el, levelHead, linkButton } from './common';
import type { RenderScreen, ScreenHandlers, ScreenView } from './common';

/**
 * One choice of a radio group.
 */
interface RadioChoice {
  value: string;
  label: string;
  onPick(): void;
}

/**
 * A radio group of the shared UI layer (a `fieldset` of native radios: one Tab stop, the arrows pick
 * the next choice). Each radio carries its focus key (`<focusId>:<value>`) and `data-<dataName>`.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {object} options The kind (`how` or `show`), the ids, the legend, the choices, and the checked value.
 * @returns {HTMLElement}
 */
function radioGroup(view: ScreenView, options: {
  kind: 'how' | 'show'; focusId: string; legend: string; dataName: string; choices: RadioChoice[]; value: string;
}): HTMLElement {
  const { kind, focusId, choices } = options;
  const group = view.own(createRadioGroup({
    ...view.ui.ui,
    name: view.id(focusId.replace(/:/g, '-')),
    legend: options.legend,
    className: `ht-pivot-wizard__${kind}`,
    options: choices.map(({ value, label }) => ({ value, label })),
    value: options.value,
  }));

  group.element.querySelectorAll('input').forEach((input) => {
    input.dataset.focus = `${focusId}:${input.value}`;
    input.dataset[options.dataName] = input.value;
  });
  // A pick re-renders the step; the focus returns to the radio with the same focus key.
  view.listen(group.element, 'change', () => choices.find(choice => choice.value === group.getValue())?.onPick());

  return group.element;
}

/**
 * "How should we add it up?": the field's everyday choices. A value the wizard cannot say (StdDev,
 * Product, …) is kept as an extra, checked choice named by its full label, until another is picked.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {number} slot The index of the number.
 * @param {ValueSpec} value The number.
 * @returns {HTMLElement}
 */
function howGroup(view: ScreenView, handlers: ScreenHandlers, slot: number, value: ValueSpec): HTMLElement {
  const { state, ctx, words } = view;
  const choices: RadioChoice[] = howChoices(ctx.fields.find(f => f.key === value.field)).map(choice => ({
    // Numbers may repeat, so no choice is disabled for matching another number.
    value: choice.aggregation,
    label: words.howName(choice.name),
    onPick: () => handlers.set(setHow(state, ctx, slot, choice.aggregation as Aggregation)),
  }));

  if (!choices.some(choice => choice.value === value.aggregation)) {
    choices.push({ value: value.aggregation, label: valueLabel(value, ctx.fields), onPick: () => {} });
  }

  return radioGroup(view, {
    kind: 'how',
    focusId: `values:${slot}:how`,
    legend: words.how,
    dataName: 'aggregation',
    choices,
    value: value.aggregation,
  });
}

/**
 * "Show it as": the number itself or a share. Another "Show values as" (Difference From, …) is kept
 * as an extra, checked choice named by the value's full label, until another is picked. Latest and
 * Earliest of a date offer no share (`showItChoices`); with only The number left the group is gone
 * (`null`).
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {number} slot The index of the number.
 * @param {ValueSpec} value The number.
 * @returns {HTMLElement|null}
 */
function showItGroup(view: ScreenView, handlers: ScreenHandlers, slot: number, value: ValueSpec): HTMLElement | null {
  const { state, ctx, words } = view;
  const current = value.showAs?.type ?? null;
  const allowed = showItChoices(ctx.fields.find(f => f.key === value.field), value.aggregation);
  // A share set elsewhere stays visible (checked) until the user picks another choice.
  const choices: RadioChoice[] = SHOW_IT_TYPES.filter(type => type === current || allowed.includes(type)).map(type => ({
    value: type ?? 'none',
    label: words.showItName(type),
    onPick: () => handlers.set(setShowIt(state, slot, type)),
  }));

  if (current !== null && !SHOW_IT_TYPES.includes(current as ShowItType)) {
    choices.push({ value: current, label: valueLabel(value, ctx.fields), onPick: () => {} });
  }

  if (choices.length === 1 && current === null) {
    return null;
  }

  return radioGroup(view, {
    kind: 'show',
    focusId: `values:${slot}:show`,
    legend: words.showIt,
    dataName: 'showAs',
    choices,
    value: current ?? 'none',
  });
}

/**
 * Builds the section of one number: its heading (from the second number), the cards ("Number of
 * orders" first while there is at most one number), and its two radio groups.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {number} slot The index of the number.
 * @returns {HTMLElement}
 */
function numberSection(view: ScreenView, handlers: ScreenHandlers, slot: number): HTMLElement {
  const { state, ctx, words } = view;
  const { values } = state.draft;
  const section = el(view, 'section', 'level');
  const value = values[slot];
  const extra: HTMLElement[] = [];

  section.dataset.slot = String(slot);

  if (slot > 0) {
    const title = value ? fieldLabel(value.field, ctx.fields) : words.anotherNumber;

    section.appendChild(levelHead(view, title, `values:${slot}:remove`, () => {
      handlers.set(value ? removeNumber(state, slot) : { ...state, adding: null });
    }));
  }

  // Without numbers the pivot counts rows, which needs something down the side.
  if (slot === 0 && values.length <= 1 && state.draft.rows.length > 0) {
    const orders = card(view, {
      key: '*',
      name: words.orders,
      detail: words.ordersHint,
      pressed: values.length === 0,
      focusKey: 'values:0:*',
      onPick: () => handlers.set(pickOrders(state)),
    });

    orders.classList.add('ht-pivot-wizard__card--orders');
    extra.push(orders);
  }

  section.appendChild(cardList(view, handlers, {
    id: `values:${slot}`,
    label: words.stepName('values'),
    choices: suggestNumbers(ctx.fields, view.count),
    pressed: value?.field ?? null,
    extra,
    onPick: key => handlers.set(pickNumber(state, ctx, slot, key)),
  }));

  if (value) {
    const showIt = showItGroup(view, handlers, slot, value);

    section.append(howGroup(view, handlers, slot, value), ...(showIt ? [showIt] : []));
  }

  return section;
}

/**
 * Step 3, numbers: a card list per number ("Number of orders" first while there is at most one), its
 * "How should we add it up?" and "Show it as" radio groups, and Add another number.
 *
 * @param {HTMLElement} root The element to fill.
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 */
export const renderNumbers: RenderScreen = (root, view, handlers) => {
  const { state, words } = view;
  const { values } = state.draft;
  const slots = Math.max(1, values.length + (state.adding === 'values' ? 1 : 0));
  const sections = Array.from({ length: slots }, (_, slot) => numberSection(view, handlers, slot));
  const actions = el(view, 'div', 'actions');

  if (values.length > 0 && state.adding !== 'values') {
    actions.appendChild(linkButton(view, {
      part: 'add-number', text: words.addNumber, focusKey: 'values:add', onClick: () => handlers.set(addNumber(state)),
    }).element);
  }

  root.replaceChildren(...sections, actions);
};
