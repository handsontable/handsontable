import { localeLowerCase } from '../../../../../helpers/string';
import { createCheckbox } from '../../../../../utils/ui/controls/checkbox';
import { createSearchInput } from '../../../../../utils/ui/controls/textInput';
import { createZoneLabel } from '../../common/controls';
import { addFilter, pickFilterField, setTotal, totalsShown, type TotalBox } from '../model';
import { suggestFilters } from '../suggest';
import { cardList, el, levelHead, linkButton, stepSection } from './common';
import type { RenderScreen, ScreenHandlers, ScreenView } from './common';

/**
 * A checklist gets a search box above it from this many values.
 */
export const SEARCH_FROM = 9;

/**
 * Tells whether a value matches the search text.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {string} value The value.
 * @param {string} query The search text.
 * @returns {boolean}
 */
function matches(view: ScreenView, value: string, query: string): boolean {
  const locale = view.ui.hot.getSettings().locale;

  return localeLowerCase(value, locale).includes(localeLowerCase(query.trim(), locale));
}

/**
 * One value of a checklist: its element and its text.
 */
interface ChecklistItem {
  item: HTMLElement;
  value: string;
}

/**
 * Builds the search box of a checklist. It filters the list in place: a re-render would move the
 * caret. The first Escape clears a search (the focus stays in the box); on an empty search it reaches
 * the Dialog plugin, which closes the wizard.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {string} field The field's key.
 * @param {ChecklistItem[]} items The values of the list.
 * @returns {HTMLElement}
 */
function checklistSearch(
  view: ScreenView, handlers: ScreenHandlers, field: string, items: ChecklistItem[],
): HTMLElement {
  const { words } = view;
  const search = view.own(createSearchInput({
    ...view.ui.ui,
    id: view.id(`search-${field.replace(/[^\w-]/g, '-')}`),
    label: words.searchIn(view.labelOf(field)),
    hideLabel: true,
    placeholder: words.search,
    value: view.queries.get(field) ?? '',
    className: 'ht-pivot-wizard__search',
  }));
  const show = (query: string): void => {
    handlers.setQuery(field, query);
    items.forEach(({ item, value }) => {
      item.hidden = !matches(view, value, query);
    });
  };

  search.control.dataset.focus = `filters:${field}:search`;
  view.listen(search.control, 'input', () => show(search.getValue()));
  view.listen(search.control, 'keydown', (event) => {
    if ((event as KeyboardEvent).key !== 'Escape' || search.getValue() === '') {
      return;
    }

    event.preventDefault();
    // The Dialog plugin closes on Escape from the shortcut manager; this press only clears the search.
    event.stopImmediatePropagation();
    search.setValue('');
    show('');
  });

  return search.element;
}

/**
 * Builds the checklist of one filtered field: its heading with Remove, the search box (from
 * `SEARCH_FROM` values), and a checkbox per value.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {string} field The field's key.
 * @param {string[]|null} keep The values the filter keeps, or `null` for all.
 * @returns {HTMLElement}
 */
function checklist(view: ScreenView, handlers: ScreenHandlers, field: string, keep: string[] | null): HTMLElement {
  const label = view.labelOf(field);
  const section = el(view, 'section', 'level');
  const values = view.allValues(field);
  const query = view.queries.get(field) ?? '';
  const list = el(view, 'div', 'checklist');
  const items: ChecklistItem[] = [];

  section.dataset.filter = field;
  section.appendChild(levelHead(view, label, `filters:${field}:remove`, () => handlers.removeFilter(field)));
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', label);

  values.forEach((value) => {
    const box = view.own(createCheckbox({
      ...view.ui.ui, label: value, checked: keep === null || keep.includes(value), className: 'ht-pivot-wizard__check',
    }));

    box.control.dataset.focus = `filters:${field}:value:${value}`;
    box.control.dataset.value = value;
    view.listen(box.control, 'change', () => handlers.toggleValue(field, value, box.getChecked() === true));
    box.element.hidden = !matches(view, value, query);
    items.push({ item: box.element, value });
    list.appendChild(box.element);
  });

  if (values.length >= SEARCH_FROM) {
    section.appendChild(checklistSearch(view, handlers, field, items));
  }

  section.appendChild(list);

  return section;
}

const TOTAL_BOXES: readonly [TotalBox, 'totalRow' | 'totalColumn' | 'totalGroups'][] = [
  ['row', 'totalRow'],
  ['column', 'totalColumn'],
  ['groups', 'totalGroups'],
];

/**
 * Builds the Totals section: a box each for the total row, the total column, and the group totals.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @returns {HTMLElement}
 */
function totalsSection(view: ScreenView, handlers: ScreenHandlers): HTMLElement {
  const { state, words } = view;
  const section = stepSection(view, 'totals', words.totals);
  const list = el(view, 'div', 'totals');
  const shown = totalsShown(state);

  TOTAL_BOXES.forEach(([which, word]) => {
    const box = view.own(createCheckbox({
      ...view.ui.ui, label: words[word], checked: shown[which], className: 'ht-pivot-wizard__check',
    }));

    box.control.dataset.focus = `totals:${which}`;
    box.control.dataset.total = which;
    view.listen(box.control, 'change', () => handlers.set(setTotal(state, which, box.getChecked() === true)));
    list.appendChild(box.element);
  });

  section.appendChild(list);

  return section;
}

/**
 * Builds the sentence of a filter the checklist cannot show (a condition), with Remove.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {string} field The field's key.
 * @returns {HTMLElement}
 */
function conditionSentence(view: ScreenView, handlers: ScreenHandlers, field: string): HTMLElement {
  const { words } = view;
  const filter = view.filterOf(field);
  const sentence = el(view, 'div', 'condition');
  const text = words.condition(
    view.labelOf(field), filter?.kind === 'condition' ? filter.sentence ?? filter.summary : '',
  );

  sentence.dataset.filter = field;
  sentence.append(el(view, 'span', 'condition-text', text), linkButton(view, {
    part: 'remove',
    text: words.remove,
    focusKey: `filters:${field}:remove`,
    label: words.removeNamed(text),
    onClick: () => handlers.removeFilter(field),
  }).element);

  return sentence;
}

/**
 * Step 4, Customize your pivot table (optional), two plain sections. Narrow down: a checklist per
 * filtered field, each with Remove (applied live to the source grid), field cards to pick a field,
 * Narrow down by another field, and a filter the checklist cannot show (a condition) as a sentence with
 * Remove. Totals: a box each for the total row, the total column, and the totals for each group
 * (`setTotal`).
 *
 * @param {HTMLElement} root The element to fill.
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 */
export const renderNarrowDown: RenderScreen = (root, view, handlers) => {
  const { state, ctx, words } = view;
  const live = view.filteredFields();
  const conditions = live.filter(field => view.filterOf(field)?.kind === 'condition');
  const slots = [...new Set([...state.filterFields, ...live.filter(field => !conditions.includes(field))])];
  const narrow = stepSection(view, 'filters', words.narrowDown);
  const term = el(view, 'p', 'term');

  term.appendChild(createZoneLabel(view.ui, 'filters', words.narrowDownTerm));

  const parts: HTMLElement[] = [
    term,
    el(view, 'p', 'section-intro', words.narrowDownIntro),
    ...conditions.map(field => conditionSentence(view, handlers, field)),
    ...slots.map((field) => {
      const filter = view.filterOf(field);

      return checklist(view, handlers, field, filter?.kind === 'values' ? filter.keep : null);
    }),
  ];

  if (slots.length === 0 || state.adding === 'filters') {
    parts.push(cardList(view, handlers, {
      id: `filters:${slots.length}`,
      label: words.narrowDown,
      choices: suggestFilters(ctx.fields, view.count, [...slots, ...conditions]),
      pressed: null,
      onPick: key => handlers.set(pickFilterField(state, key)),
    }));
  } else {
    const actions = el(view, 'div', 'actions');

    actions.appendChild(linkButton(view, {
      part: 'add-filter', text: words.addFilter, focusKey: 'filters:add', onClick: () => handlers.set(addFilter(state)),
    }).element);
    parts.push(actions);
  }

  narrow.append(...parts);
  root.replaceChildren(narrow, totalsSection(view, handlers));
};
