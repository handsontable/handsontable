import { createButton } from '../../../../utils/ui/controls/button';
import type { ButtonHandle } from '../../../../utils/ui/controls/types';
import { cloneConfig, type PivotConfig } from '../../engine';
import {
  createIconButton, createSwapButton, createZoneLabel, playSwapTurn, setSwapButtonState,
} from '../common/controls';
import { hidePivotDialog, showPivotDialog } from '../common/dialog';
import type { DialogApi } from '../common/dialog';
import { fieldLabel } from '../common/labels';
import type { PivotUiContext } from '../context';
import { DraftSession, type DraftPort } from './draft';
import {
  back, canFinish, doneSteps, jump, needsNumber, next, removeFilterField, start, startWizard, STEPS, swapBlock,
  swapSides, type Screen, type StepScreen, type WizardContext, type WizardState,
} from './model';
import { renderColumns, renderRows } from './screens/axis';
import { el, type RenderScreen, type ScreenHandlers, type ScreenView } from './screens/common';
import { renderNarrowDown } from './screens/narrowDown';
import { renderNumbers } from './screens/numbers';
import { renderWelcome } from './screens/welcome';
import { buildSketch, renderSketch } from './sketch';
import { cutPreview, renderSmallPreview, SMALL_COLUMNS, SMALL_ROWS } from './smallPreview';
import { createWizardWords, type WizardWords } from './words';

/**
 * The part of the Filters plugin of the source grid the wizard uses to restore the filters on Cancel.
 */
interface FiltersApi {
  enabled: boolean;
  exportConditions(): unknown[];
  importConditions(conditions: unknown[]): void;
  filter(): void;
}

/**
 * The block of the dialog content, and the class the dialog itself takes.
 */
const BLOCK = 'ht-pivot-wizard';

export const WIZARD_DIALOG_CLASS = 'ht-pivot-wizard-dialog';

/**
 * The number of example values on a card.
 */
const EXAMPLES = 3;
/**
 * The main steps counted in "Step 1 of 3"; step 4, Customize your pivot table, is optional.
 */
const COUNTED_STEPS = 3;

const SCREENS: Record<Screen, RenderScreen> = {
  welcome: renderWelcome, rows: renderRows, columns: renderColumns, values: renderNumbers, filters: renderNarrowDown,
};

/**
 * One open "Create a pivot table" wizard, shown with the Dialog plugin of the source grid. It builds a
 * draft step by step (Welcome on a first run, then down the side, across the top, numbers, customize)
 * and applies it on "Finish". Filters apply live to the source grid so the preview shows them; Cancel,
 * the close button, and Escape discard the draft and restore the filters the wizard opened with.
 *
 * The Dialog plugin owns Escape and the Tab containment. The wizard owns the focus inside its content:
 * it re-renders a step on every pick, so it puts the focus back on the control with the same
 * `data-focus` key (or on a stand-in when that control is gone), and moves it on a step change.
 */
export class WizardDialog {
  /**
   * The context of the pivot UI.
   *
   * @type {PivotUiContext}
   */
  #ui: PivotUiContext;
  /**
   * The Dialog plugin of the source grid.
   *
   * @type {DialogApi}
   */
  #dialog: DialogApi;
  /**
   * The words of the wizard.
   *
   * @type {WizardWords}
   */
  #words: WizardWords;
  /**
   * The draft and the filters to restore.
   *
   * @type {DraftSession}
   */
  #session: DraftSession;
  /**
   * What the transitions read: the fields and the automatic date units.
   *
   * @type {WizardContext}
   */
  #ctx: WizardContext;
  /**
   * The state of the wizard.
   *
   * @type {WizardState}
   */
  #state: WizardState;
  /**
   * The ids of the More fields sections the user opened.
   *
   * @type {Set<string>}
   */
  #openMore = new Set<string>();
  /**
   * The checklist search text per field.
   *
   * @type {Map<string, string>}
   */
  #queries = new Map<string, string>();
  /**
   * The prefix of the element ids of this dialog.
   *
   * @type {string}
   */
  #idBase: string;
  /**
   * The dialog content.
   *
   * @type {HTMLElement}
   */
  #content: HTMLElement;
  /**
   * The progress line and the step dots.
   *
   * @type {HTMLElement}
   */
  #progress: HTMLElement;
  /**
   * The question of the step.
   *
   * @type {HTMLElement}
   */
  #question: HTMLElement;
  /**
   * The pivot term of the step.
   *
   * @type {HTMLElement}
   */
  #term: HTMLElement;
  /**
   * The choices of the step.
   *
   * @type {HTMLElement}
   */
  #choices: HTMLElement;
  /**
   * The aside: the swap button over the sketch or the small preview.
   *
   * @type {HTMLElement}
   */
  #aside: HTMLElement;
  /**
   * The sketch or the small preview.
   *
   * @type {HTMLElement}
   */
  #asideBody: HTMLElement;
  /**
   * The swap button. Kept across renders, so the focus stays on it.
   *
   * @type {ButtonHandle}
   */
  #swap: ButtonHandle;
  /**
   * The close button.
   *
   * @type {ButtonHandle}
   */
  #close: ButtonHandle;
  /**
   * The footer.
   *
   * @type {HTMLElement}
   */
  #footer: HTMLElement;
  /**
   * What the hide does with the draft.
   *
   * @type {string}
   */
  #outcome: 'apply' | 'cancel' = 'cancel';
  /**
   * Whether the dialog is open.
   *
   * @type {boolean}
   */
  #open = true;
  /**
   * Whether a preview computation waits for its timer.
   *
   * @type {boolean}
   */
  #previewPending = false;
  /**
   * Whether the last render showed the "pick a number" hint.
   *
   * @type {boolean}
   */
  #wasBlocked = false;
  /**
   * Whether the last render started to block Finish, so the hint waits to be announced.
   *
   * @type {boolean}
   */
  #hintPending = false;
  /**
   * Removes the listeners and destroys the controls of the last render.
   *
   * @type {Function[]}
   */
  #disposers: (() => void)[] = [];
  /**
   * Runs once the dialog closed, with whether the draft was applied.
   *
   * @type {Function}
   */
  #onClose: (applied: boolean) => void;

  /**
   * @param {PivotUiContext} ui The context of the pivot UI.
   * @param {DialogApi} dialog The Dialog plugin of the source grid.
   * @param {Function} onClose Runs once the dialog closed, with whether the draft was applied.
   */
  constructor(ui: PivotUiContext, dialog: DialogApi, onClose: (applied: boolean) => void) {
    const { hot, controller } = ui;

    this.#ui = ui;
    this.#dialog = dialog;
    this.#onClose = onClose;
    this.#words = createWizardWords(
      (phrase, variables) => hot.getTranslatedPhrase(phrase, variables as never) as string,
    );
    this.#session = new DraftSession(this.#port());
    // Cards show the source fields: a grouped date is one card (its units are levels of the draft).
    this.#ctx = { fields: controller.getFields({}), autoDateUnits: field => controller.autoDateUnits(field) };
    this.#state = startWizard(this.#session.draft, controller.getFilteredFields()
      .map(f => f.field)
      .filter(field => controller.getFieldFilter(field)?.kind === 'values'));
    this.#idBase = ui.createId('wizard');

    const view = { ui };
    const words = this.#words;
    const header = el(view, 'div', 'header');
    const title = el(view, 'h2', 'title', words.title);
    const body = el(view, 'div', 'body');
    const main = el(view, 'div', 'main');

    this.#content = ui.ui.rootDocument.createElement('div');
    this.#content.className = BLOCK;
    this.#progress = el(view, 'div', 'progress');
    this.#question = el(view, 'h3', 'question');
    this.#term = el(view, 'p', 'term');
    this.#choices = el(view, 'div', 'choices');
    this.#aside = el(view, 'section', 'aside');
    this.#asideBody = el(view, 'div', 'aside-body');
    this.#footer = el(view, 'div', 'footer');
    this.#close = createIconButton(ui, { icon: 'chipClose', label: words.close, className: `${BLOCK}__close` });
    this.#swap = createSwapButton(ui, {
      label: words.swapSides,
      className: `${BLOCK}__swap`,
      onSwap: () => {
        this.#set(swapSides(this.#state));
        playSwapTurn(ui, this.#swap.control);
      },
    });
    this.#swap.control.dataset.focus = 'swap';
    this.#close.control.dataset.focus = 'close';
    this.#close.onActivate(() => this.close());

    title.id = `${this.#idBase}-title`;
    this.#question.tabIndex = -1;
    this.#aside.append(this.#swap.element, this.#asideBody);
    header.append(title, this.#close.element);
    main.append(this.#question, this.#term, this.#choices);
    body.append(main, this.#aside);
    this.#content.append(header, this.#progress, body, this.#footer);

    hot.addHook('afterDialogHide', this.#onHide);
    controller.on('filterChange', this.#render);
    this.#render();
    showPivotDialog(dialog, {
      content: this.#content, className: WIZARD_DIALOG_CLASS, title: words.title, titleId: title.id,
    });
    this.#focusScreen();
  }

  /**
   * The current screen.
   *
   * @returns {string}
   */
  get screen(): Screen {
    return this.#state.screen;
  }

  /**
   * The dialog content.
   *
   * @returns {HTMLElement}
   */
  get element(): HTMLElement {
    return this.#content;
  }

  /**
   * Returns the current draft (a copy).
   *
   * @returns {PivotConfig}
   */
  getDraft(): PivotConfig {
    return cloneConfig(this.#state.draft);
  }

  /**
   * Closes the wizard and discards the draft.
   */
  close(): void {
    this.#outcome = 'cancel';
    this.#hide();
  }

  /**
   * "Finish": applies the draft (when it has something down the side or across the top) and closes.
   */
  finish(): void {
    if (!canFinish(this.#state)) {
      return;
    }

    this.#outcome = 'apply';
    this.#hide();
  }

  /**
   * Hides the dialog.
   */
  #hide(): void {
    hidePivotDialog(this.#dialog);
    // A dialog another caller replaced, or a plugin that is going away, sends no hide for this one.
    this.#onHide();
  }

  /**
   * Builds what the draft session reads and writes: the config, the shown view, and the filters.
   *
   * @returns {DraftPort}
   */
  #port(): DraftPort {
    const { hot, controller } = this.#ui;
    const filters = (): FiltersApi | undefined => hot.getPlugin('filters') as unknown as FiltersApi | undefined;

    return {
      getConfig: () => controller.getConfig(),
      setConfig: config => controller.setConfig(config),
      isPivotOn: () => controller.isPivotOn(),
      enablePivot: () => controller.enablePivot(),
      exportFilters: () => (filters()?.enabled ? (filters() as FiltersApi).exportConditions() : []),
      importFilters: (conditions) => {
        const plugin = filters();

        // A grid being destroyed turns Filters off before the Pivot plugin releases this dialog.
        if (!plugin?.enabled) {
          return;
        }

        plugin.importConditions(conditions);
        plugin.filter();
      },
    };
  }

  /**
   * Replaces the state, renders, and moves the focus when the step changed.
   *
   * @param {WizardState} nextState The next state.
   */
  #set(nextState: WizardState): void {
    const screenChanged = nextState.screen !== this.#state.screen;

    this.#state = nextState;
    this.#session.edit(nextState.draft);
    this.#hintPending = false;
    this.#render();

    if (screenChanged) {
      this.#focusScreen();
      this.#announceStep();
    } else if (this.#hintPending) {
      this.#ui.announce(this.#words.needNumber);
    }
  }

  /**
   * Builds the handlers of a screen.
   *
   * @returns {ScreenHandlers}
   */
  #handlers(): ScreenHandlers {
    const { controller } = this.#ui;

    return {
      set: nextState => this.#set(nextState),
      toggleMore: (id) => {
        if (!this.#openMore.delete(id)) {
          this.#openMore.add(id);
        }

        this.#render();
      },
      setQuery: (field, text) => {
        this.#queries.set(field, text);
      },
      toggleValue: (field, value, checked) => {
        const all = this.#fieldValues(field).values;
        const filter = controller.getFieldFilter(field);
        const kept = new Set(filter?.kind === 'values' ? filter.keep : all);

        if (checked) {
          kept.add(value);
        } else {
          kept.delete(value);
        }

        const keep = all.filter(v => kept.has(v));

        // Every value kept is no filter at all; `setFieldFilter` with every value would still set one.
        controller.setFieldFilter(field, keep.length === all.length ? null : keep);
      },
      removeFilter: (field) => {
        this.#state = removeFilterField(this.#state, field);

        if (controller.getFieldFilter(field)) {
          controller.setFieldFilter(field, null);
        } else {
          this.#render();
        }
      },
    };
  }

  /**
   * Returns the values of a field by the draft's date groups (a card's examples, a checklist), or by
   * the applied ones for a field the draft no longer has.
   *
   * @param {string} key The field's key.
   * @param {number} [limit] The number of values to return.
   * @returns {{ values: string[], total: number }}
   */
  #fieldValues(key: string, limit?: number): { values: string[]; total: number } {
    const groups = this.#state.draft.dateGroups ?? {};
    const { controller } = this.#ui;

    return controller.getFields(groups).some(f => f.key === key)
      ? controller.getFieldValues(key, limit, groups)
      : controller.getFieldValues(key, limit);
  }

  /**
   * Builds the view of a screen.
   *
   * @returns {ScreenView}
   */
  #view(): ScreenView {
    const { controller, eventManager } = this.#ui;

    return {
      ui: this.#ui,
      words: this.#words,
      state: this.#state,
      ctx: this.#ctx,
      count: key => controller.getColumnGroupCount([key]),
      examples: (key) => {
        const { values, total } = this.#fieldValues(key, EXAMPLES);

        return `${values.join(', ')}${total > values.length ? '…' : ''}`;
      },
      allValues: key => this.#fieldValues(key).values,
      // The draft's grouping first, then the applied one (a filter may sit on a field the draft no
      // longer groups).
      labelOf: key => fieldLabel(
        key, [...controller.getFields(this.#state.draft.dateGroups ?? {}), ...controller.getFields()],
      ),
      filterOf: key => controller.getFieldFilter(key),
      filteredFields: () => controller.getFilteredFields().map(f => f.field),
      openMore: this.#openMore,
      queries: this.#queries,
      listen: (element, eventName, callback) => {
        this.#disposers.push(eventManager.addEventListener(element, eventName, callback));
      },
      own: (handle) => {
        this.#disposers.push(() => handle.destroy());

        return handle;
      },
      id: name => `${this.#idBase}-${name}`,
    };
  }

  /**
   * Removes the listeners and the controls of the last render.
   */
  #dispose(): void {
    const disposers = this.#disposers;

    this.#disposers = [];
    disposers.forEach(dispose => dispose());
  }

  /**
   * Renders the step, and puts the focus back where it was.
   */
  #render = (): void => {
    if (!this.#open) {
      return;
    }

    const active = this.#ui.ui.rootDocument.activeElement as HTMLElement | null;
    const focusKey = active && this.#content.contains(active) ? active.dataset.focus : undefined;
    const { screen } = this.#state;
    const view = this.#view();

    this.#dispose();
    this.#content.dataset.screen = screen;
    this.#renderProgress(view);
    this.#renderQuestion(view);
    SCREENS[screen](this.#choices, view, this.#handlers());
    this.#renderAside();
    this.#renderFooter(view);

    if (focusKey !== undefined) {
      const target = Array.from(this.#content.querySelectorAll<HTMLElement>('[data-focus]'))
        .find(node => node.dataset.focus === focusKey);

      (target ?? this.#focusAfter(focusKey)).focus();
    }
  };

  /**
   * Renders the question and the pivot term of the step.
   *
   * @param {ScreenView} view The view of the screen.
   */
  #renderQuestion(view: ScreenView): void {
    const { screen } = this.#state;
    const words = this.#words;

    if (screen === 'welcome') {
      this.#question.textContent = words.title;
      this.#question.hidden = true;
      this.#term.hidden = true;

      return;
    }

    const term = words.stepTerm(screen);

    this.#question.hidden = false;
    this.#question.textContent = words.stepQuestion(screen);
    // The term wears its zone's icon, as the zone labels in the toolbar and the field list do.
    this.#term.replaceChildren(createZoneLabel(view.ui, screen, term));
    // Step 4 has no single term: its Narrow down section shows Filter.
    this.#term.hidden = term === '';
  }

  /**
   * Returns where the focus goes when the focused control is gone after a re-render (Split it further,
   * Add another number, a Remove, a field picked on Narrow down). Without it the focus falls to the
   * page body, outside the dialog's focus scope, and the Dialog plugin's Escape and Tab stop working.
   *
   * @param {string} focusKey The focus key of the control that had the focus.
   * @returns {HTMLElement}
   */
  #focusAfter(focusKey: string): HTMLElement {
    const firstCard = (root: Element | null | undefined) => root?.querySelector<HTMLElement>(`.${BLOCK}__card`) ?? null;
    const sections = Array.from(this.#choices.querySelectorAll<HTMLElement>(`.${BLOCK}__level`));
    // A field card on Narrow down ("filters:<slot>:<field>") becomes that field's checklist.
    const filterPick = /^filters:\d+:(.+)$/.exec(focusKey)?.[1];
    let target: HTMLElement | null = null;

    if (focusKey.endsWith(':split') || focusKey === 'values:add') {
      // The new, still empty level or number is the last section.
      target = firstCard(sections[sections.length - 1]);
    } else if (focusKey === 'filters:add') {
      target = firstCard(this.#choices.querySelector(`.${BLOCK}__cards`));
    } else if (filterPick !== undefined) {
      target = sections.find(node => node.dataset.filter === filterPick)?.querySelector<HTMLElement>('input') ?? null;
    }

    return target ?? this.#question;
  }

  /**
   * Returns the progress line of a step: "Step 1 of 3 · Down the side", "Optional · …".
   *
   * @param {StepScreen} screen The step.
   * @returns {string}
   */
  #progressText(screen: StepScreen): string {
    const index = STEPS.indexOf(screen);
    const name = this.#words.stepName(screen);

    return index < COUNTED_STEPS
      ? this.#words.stepProgress(index + 1, COUNTED_STEPS, name)
      : this.#words.stepOptional(name);
  }

  /**
   * Builds the dot of one step: decoration on a first run, a button that jumps to the step when the
   * wizard edits a layout.
   *
   * @param {ScreenView} view The view of the screen.
   * @param {StepScreen} step The step.
   * @param {boolean} done Whether the step is done.
   * @returns {HTMLElement}
   */
  #dot(view: ScreenView, step: StepScreen, done: boolean): HTMLElement {
    const { screen, firstRun } = this.#state;
    const dot = el(view, firstRun ? 'span' : 'button', done ? 'dot dot--done' : 'dot');
    const name = this.#words.stepName(step);

    dot.dataset.step = step;

    if (step === screen) {
      dot.setAttribute('aria-current', 'step');
    }

    if (firstRun) {
      dot.setAttribute('aria-hidden', 'true');
    } else {
      (dot as HTMLButtonElement).type = 'button';
      dot.dataset.focus = `dot:${step}`;
      dot.setAttribute('aria-label', done ? this.#words.stepDone(name) : name);
      view.listen(dot, 'click', () => this.#set(jump(this.#state, step)));
    }

    return dot;
  }

  /**
   * Renders the progress line and the step dots.
   *
   * @param {ScreenView} view The view of the screen.
   */
  #renderProgress(view: ScreenView): void {
    const { screen } = this.#state;

    if (screen === 'welcome') {
      this.#progress.hidden = true;

      return;
    }

    const dots = el(view, 'ol', 'dots');
    // Done steps show a check (see `doneSteps`).
    const finished = doneSteps(this.#state, this.#ui.controller.getFilteredFields().length > 0);

    STEPS.forEach((step) => {
      const item = el(view, 'li', step === 'filters' ? 'dot-item dot-item--optional' : 'dot-item');

      item.appendChild(this.#dot(view, step, finished.includes(step)));
      dots.appendChild(item);
    });

    this.#progress.hidden = false;
    this.#progress.replaceChildren(el(view, 'span', 'step', this.#progressText(screen)), dots);
  }

  /**
   * Renders the aside: the sketch on the two axis steps, the small preview after them.
   */
  #renderAside(): void {
    const { controller } = this.#ui;
    const { screen, draft } = this.#state;
    const words = this.#words;

    if (screen === 'welcome') {
      this.#aside.hidden = true;

      return;
    }

    this.#aside.hidden = false;
    setSwapButtonState(this.#ui, this.#swap.control, swapBlock(this.#state));

    if (screen === 'values' || screen === 'filters') {
      this.#aside.setAttribute('aria-label', words.preview);
      this.#schedulePreview();

      return;
    }

    const dateGroups = draft.dateGroups ?? {};

    this.#aside.setAttribute('aria-label', words.sketch);
    renderSketch(this.#asideBody, buildSketch(
      draft,
      (field, limit) => controller.getFieldValues(field, limit, dateGroups),
      controller.getFields(dateGroups),
      words,
      rows => controller
        .preview({ rows, columns: [], values: [], sort: null, dateGroups }, Number.MAX_SAFE_INTEGER).rows
        .filter(row => row.kind !== 'grandTotal')
        .map(row => ({ label: row.cells[0] ?? '', level: row.level })),
    ), words);
  }

  /**
   * Adds one footer button.
   *
   * @param {ScreenView} view The view of the screen.
   * @param {string} name The name of the button: its class and its focus key.
   * @param {string} label The text.
   * @param {Function} onClick Runs on activation.
   * @param {boolean} [primary] Whether the button is the main action.
   * @returns {ButtonHandle}
   */
  #footerButton(view: ScreenView, name: string, label: string, onClick: () => void, primary = false): ButtonHandle {
    const handle = view.own(createButton({
      ...this.#ui.ui, label, variant: primary ? 'primary' : 'secondary', className: `${BLOCK}__${name}`,
    }));

    handle.control.dataset.focus = name;
    handle.onActivate(onClick);

    return handle;
  }

  /**
   * Renders the footer: Cancel, then Start, or Back, Next, and Finish with the "pick a number" hint.
   *
   * @param {ScreenView} view The view of the screen.
   */
  #renderFooter(view: ScreenView): void {
    const { screen } = this.#state;
    const words = this.#words;
    const parts: HTMLElement[] = [this.#footerButton(view, 'cancel', words.cancel, () => this.close()).element];

    if (screen === 'welcome') {
      parts.push(this.#footerButton(view, 'start', words.start, () => this.#set(start(this.#state)), true).element);
      this.#wasBlocked = false;
    } else {
      parts.push(...this.#stepButtons(view, screen));
    }

    this.#footer.replaceChildren(...parts);
  }

  /**
   * Builds Back, Next, and Finish of a step. Across the top alone with no number would be an empty
   * pivot table: Finish, and Next past step 3, wait for a number (or a field down the side), and a hint
   * says so.
   *
   * @param {ScreenView} view The view of the screen.
   * @param {StepScreen} screen The step.
   * @returns {HTMLElement[]}
   */
  #stepButtons(view: ScreenView, screen: StepScreen): HTMLElement[] {
    const { firstRun } = this.#state;
    const words = this.#words;
    const blocked = needsNumber(this.#state);
    const hint = el(view, 'p', 'footer-hint', words.needNumber);
    const parts: HTMLElement[] = [];
    let described = false;
    const describe = (handle: ButtonHandle): void => {
      if (blocked) {
        handle.control.setAttribute('aria-describedby', hint.id);
        described = true;
      }
    };

    hint.id = view.id('hint');

    if (back(this.#state) !== this.#state) {
      parts.push(this.#footerButton(view, 'back', words.back, () => this.#set(back(this.#state))).element);
    }

    // Next on every step but the last; on step 3 it leads to the optional step, so Finish is primary.
    if (screen !== 'filters') {
      const nextButton = this.#footerButton(
        view, 'next', words.next, () => this.#set(next(this.#state)), firstRun && screen !== 'values',
      );

      if (screen === 'values') {
        nextButton.setDisabled(blocked);
        describe(nextButton);
      }

      parts.push(nextButton.element);
    }

    // A first run finishes from step 3 on; an edit can finish on every step.
    if (!firstRun || screen === 'values' || screen === 'filters') {
      const finishButton = this.#footerButton(view, 'finish', words.finish, () => this.finish(), true);

      finishButton.setDisabled(!canFinish(this.#state));
      describe(finishButton);
      parts.push(finishButton.element);
    }

    if (described) {
      // Right after Cancel: Cancel stays at the start, the hint leads into Back, Next, and Finish.
      parts.unshift(hint);

      this.#hintPending = !this.#wasBlocked;
    }

    this.#wasBlocked = described;

    return parts;
  }

  /**
   * Computes the small preview in a later task; a burst of changes computes it once.
   */
  #schedulePreview(): void {
    const words = this.#words;

    if (!canFinish(this.#state)) {
      renderSmallPreview(
        this.#asideBody, null, needsNumber(this.#state) ? words.previewNeedsNumber : words.previewHint,
      );

      return;
    }

    if (this.#previewPending) {
      return;
    }

    this.#previewPending = true;
    this.#ui.hot._registerTimeout(this.#renderPreview, 0);
  }

  /**
   * Renders the small preview of the draft.
   */
  #renderPreview = (): void => {
    this.#previewPending = false;

    const { screen, draft } = this.#state;

    if (!this.#open || (screen !== 'values' && screen !== 'filters') || !canFinish(this.#state)) {
      return;
    }

    const preview = cutPreview(this.#ui.controller.preview(draft, SMALL_ROWS), this.#words, SMALL_ROWS, SMALL_COLUMNS);

    renderSmallPreview(this.#asideBody, preview, this.#words.previewHint);
  };

  /**
   * Moves the focus to the step: Start on Welcome, the question on a step.
   */
  #focusScreen(): void {
    const target = this.#state.screen === 'welcome'
      ? this.#footer.querySelector<HTMLElement>(`.${BLOCK}__start`)
      : this.#question;

    target?.focus();
  }

  /**
   * Announces the progress line of the step: the focus move reads only the question.
   */
  #announceStep(): void {
    const { screen } = this.#state;

    if (screen !== 'welcome') {
      // One message: a second polite announcement would replace the first before it is read.
      const parts = [this.#progressText(screen), ...(this.#hintPending ? [this.#words.needNumber] : [])];

      this.#ui.announce(parts.join('. '));
    }
  }

  /**
   * The dialog hid: applies or drops the draft, and releases everything.
   */
  #onHide = (): void => {
    if (!this.#open) {
      return;
    }

    const { hot, controller } = this.#ui;

    this.#open = false;
    hot.removeHook('afterDialogHide', this.#onHide);
    controller.off('filterChange', this.#render);
    this.#dispose();
    this.#swap.destroy();
    this.#close.destroy();
    // The Dialog plugin keeps the last content in its hidden element.
    this.#content.remove();

    const applied = this.#outcome === 'apply';

    if (applied) {
      this.#session.apply();
    } else {
      this.#session.cancel();
    }

    this.#onClose(applied);
  };
}
