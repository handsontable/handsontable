import { createButton } from '../../../../../utils/ui/controls/button';
import type { ButtonHandle } from '../../../../../utils/ui/controls/types';
import type { FieldFilter } from '../../../controller/controller';
import type { PivotUiContext } from '../../context';
import { fieldLabel } from '../../common/labels';
import type { WizardContext, WizardState } from '../model';
import type { Choices, DistinctCount } from '../suggest';
import type { WizardWords } from '../words';

const BLOCK = 'ht-pivot-wizard';

/**
 * What a screen reads: the state, the fields, the controller's views of the data, and what it builds
 * its controls with.
 */
export interface ScreenView {
  /**
   * The context of the pivot UI: the document, the shared controls, the icons.
   */
  ui: PivotUiContext;
  /**
   * The words of the wizard.
   */
  words: WizardWords;
  state: WizardState;
  ctx: WizardContext;
  count: DistinctCount;
  /**
   * A field's first values as a card line, for example "Americas, Asia, Europe…".
   */
  examples(key: string): string;
  /**
   * Every distinct value of a field (for the checklist).
   */
  allValues(key: string): string[];
  /**
   * A field's label, the fields date grouping adds included (`Years`), which the cards (`ctx.fields`)
   * do not list.
   */
  labelOf(key: string): string;
  /**
   * The live filter on a field.
   */
  filterOf(key: string): FieldFilter | null;
  /**
   * The fields with a filter, in the source grid's order.
   */
  filteredFields(): string[];
  /**
   * The ids of the More fields sections the user opened.
   */
  openMore: ReadonlySet<string>;
  /**
   * The checklist search text per field.
   */
  queries: ReadonlyMap<string, string>;
  /**
   * Adds a listener that is removed before the next render of the step.
   */
  listen(element: HTMLElement, eventName: string, callback: (event: Event) => void): void;
  /**
   * Keeps a control handle to destroy before the next render of the step.
   */
  own<T extends { destroy(): void }>(handle: T): T;
  /**
   * Returns an element id, unique in the document, for a name inside the wizard.
   */
  id(name: string): string;
}

/**
 * What a screen can do: replace the state, open a More fields section, and edit the live filters.
 */
export interface ScreenHandlers {
  set(next: WizardState): void;
  toggleMore(id: string): void;
  setQuery(field: string, text: string): void;
  toggleValue(field: string, value: string, checked: boolean): void;
  removeFilter(field: string): void;
}

/**
 * A screen: renders its choices into `root`, replacing its content.
 */
export type RenderScreen = (root: HTMLElement, view: ScreenView, handlers: ScreenHandlers) => void;

/**
 * Creates an element with the class of a wizard part (and text).
 *
 * @param {ScreenView} view The view of the screen.
 * @param {string} tag The tag name.
 * @param {string} part The part of the wizard block (`card-name`), or `''` for no class.
 * @param {string} [text] The text content.
 * @returns {HTMLElement}
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  view: Pick<ScreenView, 'ui'>, tag: K, part: string, text?: string,
): HTMLElementTagNameMap[K] {
  const node = view.ui.ui.rootDocument.createElement(tag);

  if (part !== '') {
    node.className = part.split(' ').map(name => `${BLOCK}__${name}`).join(' ');
  }

  if (text !== undefined) {
    node.textContent = text;
  }

  return node;
}

/**
 * A link-styled action ("+ Split it further", "Remove"): a ghost button of the shared UI layer.
 * `focusKey` marks it so the focus survives a re-render.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {object} options The part, the text, the focus key, and the action.
 * @returns {ButtonHandle}
 */
export function linkButton(view: ScreenView, options: {
  part: string; text: string; focusKey: string; label?: string; onClick(): void;
}): ButtonHandle {
  const handle = view.own(createButton({
    ...view.ui.ui, label: options.text, ghost: true, className: `${BLOCK}__link ${BLOCK}__${options.part}`,
  }));

  handle.control.dataset.focus = options.focusKey;

  if (options.label !== undefined) {
    handle.control.setAttribute('aria-label', options.label);
  }

  handle.onActivate(options.onClick);

  return handle;
}

/**
 * The options of a choice card.
 */
export interface CardOptions {
  key: string;
  name: string;
  detail: string;
  pressed: boolean;
  suggested?: boolean;
  focusKey: string;
  onPick(): void;
}

/**
 * A choice card: a toggle button with the name, an optional "Suggested" badge, and a line of examples.
 * The shared button takes one text, so the card is a plain `button` with its own parts.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {CardOptions} options The card.
 * @returns {HTMLButtonElement}
 */
export function card(view: ScreenView, options: CardOptions): HTMLButtonElement {
  const node = el(view, 'button', 'card');
  const head = el(view, 'span', 'card-head');

  node.type = 'button';
  node.dataset.focus = options.focusKey;
  node.dataset.field = options.key;
  node.setAttribute('aria-pressed', String(options.pressed));
  head.appendChild(el(view, 'span', 'card-name', options.name));

  if (options.suggested) {
    head.appendChild(el(view, 'span', 'badge', view.words.suggested));
  }

  node.append(head, el(view, 'span', 'card-detail', options.detail));
  view.listen(node, 'click', options.onPick);

  return node;
}

/**
 * The options of a card list.
 */
export interface CardListOptions {
  id: string;
  label: string;
  choices: Choices;
  pressed: string | null;
  extra?: HTMLElement[];
  onPick(key: string): void;
}

/**
 * Renders the cards of one list: `extra` cards and the best-suited ones at once, the rest under a
 * collapsed More fields toggle (open when the user opened it, or when it holds the pressed card).
 *
 * @param {ScreenView} view The view of the screen.
 * @param {ScreenHandlers} handlers The handlers of the screen.
 * @param {CardListOptions} options The list.
 * @returns {HTMLElement}
 */
export function cardList(view: ScreenView, handlers: ScreenHandlers, options: CardListOptions): HTMLElement {
  const { ctx, words } = view;
  const { choices, pressed } = options;
  const root = el(view, 'div', 'cards');
  const group = el(view, 'div', 'card-group');
  const make = (key: string) => card(view, {
    key,
    name: fieldLabel(key, ctx.fields),
    detail: view.examples(key),
    pressed: pressed === key,
    suggested: choices.suggested === key,
    focusKey: `${options.id}:${key}`,
    onPick: () => options.onPick(key),
  });

  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', options.label);
  group.append(...(options.extra ?? []), ...choices.best.map(make));
  root.appendChild(group);

  if (choices.more.length > 0) {
    const open = view.openMore.has(options.id) || (pressed !== null && choices.more.includes(pressed));
    const toggle = view.own(createButton({ ...view.ui.ui, label: words.moreFields, className: `${BLOCK}__more` }));
    const more = el(view, 'div', 'card-group card-group--more');

    more.id = view.id(`more-${options.id.replace(/[^\w-]/g, '-')}`);
    toggle.control.dataset.focus = `${options.id}:more`;
    toggle.setExpanded(open);
    toggle.control.setAttribute('aria-controls', more.id);
    toggle.onActivate(() => handlers.toggleMore(options.id));
    more.setAttribute('role', 'group');
    more.setAttribute('aria-label', words.moreFieldsOf(options.label));
    more.hidden = !open;
    more.append(...choices.more.map(make));
    root.append(toggle.element, more);
  }

  return root;
}

/**
 * A level heading with an optional Remove link (a second level, another number, a filter).
 *
 * @param {ScreenView} view The view of the screen.
 * @param {string} text The heading.
 * @param {string|null} removeKey The focus key of the Remove link, or `null` for none.
 * @param {Function} onRemove Runs on Remove.
 * @returns {HTMLElement}
 */
export function levelHead(view: ScreenView, text: string, removeKey: string | null, onRemove: () => void): HTMLElement {
  const head = el(view, 'div', 'level-head');

  head.appendChild(el(view, 'span', 'level-title', text));

  if (removeKey !== null) {
    head.appendChild(linkButton(view, {
      part: 'remove',
      text: view.words.remove,
      focusKey: removeKey,
      label: view.words.removeNamed(text),
      onClick: onRemove,
    }).element);
  }

  return head;
}

/**
 * A plain section of step 4 (Narrow down, Totals): a `section` labeled by its heading, always open.
 * `data-section` names it for tests.
 *
 * @param {ScreenView} view The view of the screen.
 * @param {string} id The name of the section.
 * @param {string} title The heading.
 * @returns {HTMLElement}
 */
export function stepSection(view: ScreenView, id: string, title: string): HTMLElement {
  const section = el(view, 'section', 'section');
  const heading = el(view, 'h4', 'section-title', title);

  heading.id = view.id(`section-${id}`);
  section.dataset.section = id;
  section.setAttribute('aria-labelledby', heading.id);
  section.appendChild(heading);

  return section;
}
