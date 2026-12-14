import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, assertKnownBundle, type Bundle } from '../bundle';
import { ComboboxPage, readActiveEditorReferences } from './ComboboxPage';

export type ListEditorCellType = 'autocomplete' | 'dropdown';

/**
 * The cell types whose commit moves the browser focus the same way: the two list editors, and the
 * `handsontable` and `text` editors they are compared with, and the `multiselect` editor, whose search
 * field narrows its list the way typing narrows the autocomplete list.
 */
export type EditorCellType = ListEditorCellType | 'handsontable' | 'text' | 'select' | 'multiselect';

/**
 * The element holding the browser focus: a data cell by its coordinates, the active editor's field, or
 * anything else by its tag.
 */
export type FocusTarget = { cell: [number, number] } | { editorField: true } | { other: string };

/**
 * What the open editor's field points at, resolved in the page: each id reference is followed to the
 * element it names, so a reference to a missing element reads as `null` rather than as a string.
 */
export interface ReferencedElements {
  controls: { role: string | null, isListRoot: boolean } | null;
  activeDescendant: {
    role: string | null;
    selected: string | null;
    text: string;
    inList: boolean;
  } | null;
}

/**
 * The roles the list editor writes, read with `ariaTags: false`.
 */
export interface ListRoles {
  input: string | null;
  listRoot: string | null;
  cells: (string | null)[];
}

interface FixtureEditor {
  isOpened(): boolean;
  query: string | null;
  TEXTAREA: HTMLInputElement;
  getEditedCell(): HTMLTableCellElement | null;
  htEditor: {
    rootElement: HTMLElement;
    getSelectedLast(): number[] | undefined;
    selectCell(row: number, col: number, endRow?: number, endCol?: number, scrollToCell?: boolean): boolean;
    scrollViewportTo(options: { row: number, verticalSnap: 'top' }): boolean;
    addHookOnce(name: string, callback: () => void): void;
    render(): void;
  };
}

interface FixtureWindow {
  htResolveQueries(): number;
  htPendingQueries: { resolved: boolean }[];
  htAnnouncements?: string[];
  htGridDraws?: number;
  hot: {
    addHook(name: string, callback: () => void): void;
    selectCell(row: number, col: number): boolean;
    getActiveEditor(): FixtureEditor | undefined;
    getCoords(element: Element): { row: number, col: number } | null;
    getDataAtCell(row: number, col: number): unknown;
    getCurrentThemeName(): string | undefined;
    useTheme(themeName: string): void;
    rootElement: HTMLElement;
  };
}

/**
 * Page Object for the structure, name, and references of the autocomplete and dropdown editors' list
 * (`tests/fixtures/demo/cell-dropdown-arrow.html`).
 *
 * The open list is read through `list` (`ComboboxPage`), so a spec about the `autocomplete` or `dropdown`
 * list never touches the list's own markup. The methods that read or drive the nested grid through its
 * API (`listCellCount()`, `listRoles()`, `listSelection()`, `selectListRow()`, `scrollListToRow()`,
 * `renderList()`, `focusableListCellCount()`) are for `handsontable-editor-grid-popup.spec.ts`: the `handsontable` editor keeps
 * its nested grid.
 *
 * Openness is read through `hot.getActiveEditor()`: a closed editor's input stays in the DOM.
 */
export class EditorListA11yPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly cellType: EditorCellType;
  /**
   * The open editor's list, read through its page object.
   */
  readonly list: ComboboxPage;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd', cellType: EditorCellType = 'autocomplete') {
    assertKnownBundle(bundle, '(page, theme, bundle, cellType)');
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.cellType = cellType;
    this.list = new ComboboxPage(page);
  }

  /**
   * Opens the fixture and waits for its first cell.
   *
   * @param {object} [options] Fixture options.
   * @param {boolean} [options.longSource] Give the list 200 choices, `Al 001` to `Al 200`.
   * @param {boolean} [options.asyncSource] Give the list its three choices through a function `source`
   * that answers only on {@link EditorListA11yPage#resolveQueries}.
   * @param {boolean} [options.strict] Make the `autocomplete` or `handsontable` column strict.
   * @param {boolean} [options.allowHtml] Turn `allowHtml` on and wrap each choice in `<b>`.
   * @param {boolean} [options.ariaTags] The grid's `ariaTags` setting.
   * @param {boolean} [options.enterStays] Set `enterMoves: { row: 0, col: 0 }`, so Enter keeps the selection
   * on the edited cell.
   * @param {boolean} [options.heldValidator] Give the column a validator that answers only on
   * {@link EditorListA11yPage#releaseValidations}.
   * @param {boolean} [options.passValidator] Give the column a validator that accepts every value.
   * @param {boolean} [options.rejectValidator] Give the column a validator that rejects every value, with
   * `allowInvalid: false`.
   * @param {boolean} [options.contextMenu] Turn the context menu on.
   * @param {boolean} [options.outsideClickDeselects] The grid's `outsideClickDeselects` setting.
   * @param {boolean} [options.twoListColumns] Give the `handsontable` list a second column (`Alpha code`).
   * @param {boolean} [options.listHeaders] Give the `handsontable` list column headers (`Name`, `Code`).
   * @param {boolean} [options.innerAriaTags] The `ariaTags` setting of the `handsontable` list's own
   * settings; `true` leaves it out.
   * @param {boolean} [options.rtl] Build a right-to-left grid in a right-to-left document.
   * @param {boolean} [options.frozen] Freeze the first column of a narrow grid with eight plain columns more, so
   * the grid scrolls sideways.
   * @param {boolean} [options.imeFastEdit] Turn `imeFastEdit` on.
   */
  async goto({
    longSource = false, asyncSource = false, strict = false, allowHtml = false, ariaTags = true, enterStays = false,
    heldValidator = false, passValidator = false, rejectValidator = false, contextMenu = false,
    outsideClickDeselects = true,
    twoListColumns = false, listHeaders = false, innerAriaTags = true, rtl = false, frozen = false,
    imeFastEdit = false,
  }: {
    longSource?: boolean, asyncSource?: boolean, strict?: boolean, allowHtml?: boolean, ariaTags?: boolean,
    enterStays?: boolean, heldValidator?: boolean, passValidator?: boolean, rejectValidator?: boolean,
    contextMenu?: boolean,
    outsideClickDeselects?: boolean, twoListColumns?: boolean, listHeaders?: boolean, innerAriaTags?: boolean,
    rtl?: boolean, frozen?: boolean, imeFastEdit?: boolean,
  } = {}): Promise<void> {
    const query = `theme=${this.theme}&bundle=${this.bundle}&cellType=${this.cellType}`
      + (longSource ? '&source=200' : '')
      + (asyncSource ? '&source=async' : '')
      + (strict ? '&strict=true' : '')
      + (allowHtml ? '&allowHtml=true' : '')
      + (ariaTags ? '' : '&ariaTags=false')
      + (enterStays ? '&enterMoves=stay' : '')
      + (heldValidator ? '&validator=held' : '')
      + (passValidator ? '&validator=pass' : '')
      + (rejectValidator ? '&validator=reject' : '')
      + (contextMenu ? '&contextMenu=true' : '')
      + (outsideClickDeselects ? '' : '&outsideClickDeselects=false')
      + (twoListColumns ? '&columns=2' : '')
      + (listHeaders ? '&listHeaders=true' : '')
      + (innerAriaTags ? '' : '&innerAria=false')
      + (rtl ? '&dir=rtl' : '')
      + (frozen ? '&frozen=1' : '')
      + (imeFastEdit ? '&imeFastEdit=true' : '');

    await this.page.goto(`/tests/fixtures/demo/cell-dropdown-arrow.html?${query}`);
    await awaitBundle(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell, by visual row and column.
   */
  cell(row: number, col: number): Locator {
    return this.page.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The editor's field, the combobox, by its accessible name.
   */
  combobox(name: string): Locator {
    return this.page.getByRole('combobox', { name, exact: true });
  }

  /**
   * The editor's field by its accessible name, also while the editor is closed: the closed field stays
   * in the DOM, out of view.
   */
  field(name: string): Locator {
    return this.page.getByRole('combobox', { name, exact: true, includeHidden: true });
  }

  /**
   * The editor's list, by its accessible name.
   */
  listbox(name: string): Locator {
    return this.page.getByRole('listbox', { name, exact: true });
  }

  /**
   * The drawn labels of the given options, one element per option, in order: an option that marks a match
   * holds a visually hidden copy of its label beside the drawn one, so its own text is the label twice, and
   * the drawn label is its `span.ht-listbox__label`; any other option is its own label.
   *
   * @param {Locator} options The options (or the cells of the nested grid, which are their own labels).
   * @returns {Locator} The labels.
   */
  drawnLabels(options: Locator): Locator {
    return options.locator(
      'xpath=self::*[not(span[contains(concat(" ", @class, " "), " ht-listbox__label ")])]'
      + ' | span[contains(concat(" ", @class, " "), " ht-listbox__label ")]',
    );
  }

  /**
   * The `handsontable` editor's list, a grid, by its accessible name.
   */
  gridPopup(name: string): Locator {
    return this.page.getByRole('grid', { name, exact: true });
  }

  /**
   * The editor's field, found by its class whatever its ARIA. The holder of the active editor is the one
   * not hidden.
   */
  get editorInput(): Locator {
    return this.page.locator('.handsontableInputHolder:not(.ht_editor_hidden) .handsontableInput');
  }

  /**
   * The multi-select editor's search field of cell (0, 0), by its accessible name, which names the cell.
   */
  multiSelectSearch(): Locator {
    return this.page.getByRole('searchbox', { name: 'Search options for A, row 1', exact: true });
  }

  /**
   * The options the open multi-select editor lists, one `li` each.
   */
  multiSelectOptions(): Locator {
    return this.page.locator('.ht-multi-select-editor ul > li');
  }

  /**
   * The text the multi-select editor shows when its search matches no option.
   */
  multiSelectNoResults(): Locator {
    return this.page.locator('.ht-multi-select-editor .ht-multi-select-editor-no-results');
  }

  /**
   * The announcer's polite live region, which the list editors announce a narrowed list through.
   */
  get politeRegion(): Locator {
    return this.page.locator('.ht-portal [role="status"][aria-live="polite"]');
  }

  /**
   * Starts recording every non-empty text written into the polite live region, so a spec can count
   * announcements rather than read the last one. The announcer clears the region before each message,
   * so an empty text is not an announcement.
   */
  async startAnnouncementLog(): Promise<void> {
    await this.page.evaluate(() => {
      const fixtureWindow = window as unknown as FixtureWindow;
      const region = document.querySelector('.ht-portal [role="status"][aria-live="polite"]')!;

      fixtureWindow.htAnnouncements = [];
      new MutationObserver(() => {
        const text = region.textContent ?? '';

        if (text !== '') {
          fixtureWindow.htAnnouncements!.push(text);
        }
      }).observe(region, { childList: true, characterData: true, subtree: true });
    });
  }

  /**
   * The texts recorded since {@link EditorListA11yPage#startAnnouncementLog}, in the order written.
   */
  async announcements(): Promise<string[]> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).htAnnouncements ?? []);
  }

  /**
   * Answers every query the asynchronous `source` holds, and returns how many it answered.
   */
  async resolveQueries(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).htResolveQueries());
  }

  /**
   * The text the active editor last queried its list with.
   */
  async listQuery(): Promise<string | null> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getActiveEditor()?.query ?? null);
  }

  /**
   * The number of queries the asynchronous `source` holds unanswered.
   */
  async pendingQueryCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).htPendingQueries
      .filter(entry => !entry.resolved).length);
  }

  /**
   * Waits for the asynchronous `source` to receive a query, then answers it.
   */
  async answerNextQuery(): Promise<void> {
    await expect.poll(() => this.resolveQueries()).toBeGreaterThan(0);
  }

  /**
   * Selects a cell through the API, so the keys that follow reach the grid.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as FixtureWindow).hot.selectCell(r, c);
    }, [row, col]);
    await expect(this.cell(row, col)).toHaveClass(/\bcurrent\b/);
  }

  /**
   * Selects a cell with a press near its top-left corner, away from the dropdown arrow, which would open
   * the editor.
   */
  async clickCell(row: number, col: number): Promise<void> {
    await this.cell(row, col).click({ position: { x: 4, y: 4 } });
    await expect(this.cell(row, col)).toHaveClass(/\bcurrent\b/);
  }

  /**
   * Whether the active cell editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getActiveEditor()?.isOpened() ?? false);
  }

  /**
   * Selects a cell and opens its editor with Enter.
   */
  async openEditorAt(row: number, col: number): Promise<void> {
    await this.selectCell(row, col);
    await this.page.keyboard.press('Enter');
    await expect.poll(() => this.isEditorOpened()).toBe(true);
  }

  /**
   * Closes the editor with Escape.
   */
  async cancelEditor(): Promise<void> {
    await this.page.keyboard.press('Escape');
    await expect.poll(() => this.isEditorOpened()).toBe(false);
  }

  /**
   * The element holding the browser focus. A data cell of the grid reads as its coordinates, so a
   * recycled `td` cannot pass for another cell; the active editor's field reads as such whether it is
   * a `textarea` or an `input`.
   */
  async focusTarget(): Promise<FocusTarget> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as FixtureWindow;
      const active = document.activeElement;

      if (active !== null && active === hot.getActiveEditor()?.TEXTAREA) {
        return { editorField: true as const };
      }

      if (active instanceof HTMLTableCellElement && hot.rootElement.contains(active)) {
        const coords = hot.getCoords(active);

        if (coords !== null && coords.row >= 0 && coords.col >= 0) {
          return { cell: [coords.row, coords.col] as [number, number] };
        }
      }

      return { other: active === null ? 'null' : active.tagName.toLowerCase() };
    });
  }

  /**
   * The element holding the browser focus once `frames` animation frames have passed, so a focus move a
   * timer makes after a commit is caught. Pair it with a
   * positive {@link EditorListA11yPage#focusTarget} poll: on its own, a wait proves nothing.
   */
  async focusTargetAfterFrames(frames: number): Promise<FocusTarget> {
    await this.page.evaluate(count => new Promise<void>((resolve) => {
      let left = count;
      const tick = () => {
        left -= 1;

        if (left <= 0) {
          resolve();
        } else {
          requestAnimationFrame(tick);
        }
      };

      requestAnimationFrame(tick);
    }), frames);

    return this.focusTarget();
  }

  /**
   * The number of validations the held validator has not answered yet.
   */
  async heldValidationCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htHeldValidations: unknown[] }).htHeldValidations.length);
  }

  /**
   * Answers every validation the held validator holds, and returns how many it answered.
   */
  async releaseValidations(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htReleaseValidations(): number }).htReleaseValidations());
  }

  /**
   * Whether the browser focus is inside the open context menu.
   */
  async isFocusInContextMenu(): Promise<boolean> {
    return this.page.evaluate(() => !!document.activeElement?.closest('.htContextMenu'));
  }

  /**
   * The active cell of the last selection layer, or `null` without a selection.
   */
  async selectedCell(): Promise<[number, number] | null> {
    return this.page.evaluate(() => {
      const selected = (window as unknown as { hot: { getSelectedLast(): number[] | undefined } })
        .hot.getSelectedLast();

      return selected === undefined ? null : [selected[0], selected[1]] as [number, number];
    });
  }

  /**
   * Commits the editor with Enter.
   */
  async commitEditor(): Promise<void> {
    await this.page.keyboard.press('Enter');
    await expect.poll(() => this.isEditorOpened()).toBe(false);
  }

  /**
   * Follows the open editor's `aria-controls` and `aria-activedescendant` to the elements they name, in
   * one evaluation, through `readActiveEditorReferences()`, so it reads while the list is hidden.
   */
  async referencedElements(): Promise<ReferencedElements> {
    const { controls, activeDescendant } = await readActiveEditorReferences(this.page);

    return {
      controls: controls === null ? null : { role: controls.role, isListRoot: controls.isList },
      activeDescendant: activeDescendant === null ? null : {
        role: activeDescendant.role,
        selected: activeDescendant.selected,
        text: activeDescendant.label,
        inList: activeDescendant.inList,
      },
    };
  }

  /**
   * The active editor's field state as a screen reader reads it, in one evaluation: `aria-expanded`, the raw
   * `aria-controls` and `aria-activedescendant` values, and the text of the element `aria-activedescendant`
   * names, or `null` when it names no element (a missing id) or nothing.
   */
  async fieldReferences(): Promise<{
    expanded: string | null, controls: string | null, activeDescendant: string | null, activeText: string | null,
  }> {
    return this.page.evaluate(() => {
      const input = (window as unknown as FixtureWindow).hot.getActiveEditor()!.TEXTAREA;
      const activeDescendant = input.getAttribute('aria-activedescendant');
      const active = activeDescendant === null ? null : input.ownerDocument.getElementById(activeDescendant);

      return {
        expanded: input.getAttribute('aria-expanded'),
        controls: input.getAttribute('aria-controls'),
        activeDescendant,
        // The drawn label of an option that marks a match (see `drawnLabels()`), or the option's own text.
        activeText: active === null
          ? null
          : (active.querySelector(':scope > .ht-listbox__label') ?? active).textContent ?? '',
      };
    });
  }

  /**
   * The roles on the editor's field, the list root, and the list cells, read with `ariaTags: false`.
   */
  async listRoles(): Promise<ListRoles> {
    return this.page.evaluate(() => {
      const editor = (window as unknown as FixtureWindow).hot.getActiveEditor()!;
      const listRoot = editor.htEditor.rootElement;

      return {
        input: editor.TEXTAREA.getAttribute('role'),
        listRoot: listRoot.getAttribute('role'),
        cells: Array.from(listRoot.querySelectorAll('td')).map(td => td.getAttribute('role')),
      };
    });
  }

  /**
   * The number of cells the `handsontable` editor's list draws in its master table.
   */
  async listCellCount(): Promise<number> {
    return this.page.evaluate(() => {
      const editor = (window as unknown as FixtureWindow).hot.getActiveEditor()!;

      return editor.htEditor.rootElement.querySelectorAll('.ht_master td').length;
    });
  }

  /**
   * The active cell of the `handsontable` editor's list selection, or `null` when it highlights nothing.
   */
  async listSelection(): Promise<[number, number] | null> {
    return this.page.evaluate(() => {
      const selected = (window as unknown as FixtureWindow).hot.getActiveEditor()!.htEditor.getSelectedLast();

      return selected === undefined ? null : [selected[0], selected[1]] as [number, number];
    });
  }

  /**
   * Selects a row of the `handsontable` editor's nested list grid through the grid's API. With
   * `scrollToCell: false` the list does not scroll to the row, so the row can be one the list has not
   * drawn: the state the editor's wait for an undrawn cell is for, which no key or wheel reaches.
   */
  async selectListRow(row: number, scrollToCell = true): Promise<void> {
    await this.page.evaluate(([listRow, scroll]) => {
      (window as unknown as FixtureWindow).hot.getActiveEditor()!.htEditor
        .selectCell(listRow as number, 0, undefined, undefined, scroll as boolean);
    }, [row, scrollToCell]);
  }

  /**
   * Scrolls the list so the given row is at its top, as a wheel over the list would, and waits for the
   * list to have answered the scroll.
   */
  async scrollListToRow(row: number): Promise<void> {
    await this.page.evaluate(listRow => new Promise<void>((resolve) => {
      const { htEditor } = (window as unknown as FixtureWindow).hot.getActiveEditor()!;

      htEditor.addHookOnce('afterScrollVertically', () => resolve());
      htEditor.scrollViewportTo({ row: listRow, verticalSnap: 'top' });
    }), row);
  }

  /**
   * The caret of the active editor's field: where its selection starts and ends.
   */
  async caret(): Promise<{ start: number | null, end: number | null }> {
    return this.page.evaluate(() => {
      const input = (window as unknown as FixtureWindow).hot.getActiveEditor()!.TEXTAREA;

      return { start: input.selectionStart, end: input.selectionEnd };
    });
  }

  /**
   * Whether the browser focus is on an element inside the open list.
   */
  async isFocusInList(): Promise<boolean> {
    return this.list.hasFocus();
  }

  /**
   * The number of the list's cells that carry a `tabindex`, and so could take the focus.
   */
  async focusableListCellCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getActiveEditor()!.htEditor.rootElement
      .querySelectorAll('td[tabindex]').length);
  }

  /**
   * Starts recording every Tab keydown the page receives, in the capture phase on the window, before any
   * handler of the grid runs. The recorded event objects keep their `defaultPrevented` flag after the
   * dispatch, so {@link EditorListA11yPage#tabKeysDefaultPrevented} reads what the handlers decided.
   */
  async startTabKeyLog(): Promise<void> {
    await this.page.evaluate(() => {
      const log: KeyboardEvent[] = [];

      (window as unknown as { htTabKeyLog: KeyboardEvent[] }).htTabKeyLog = log;
      window.addEventListener('keydown', (event) => {
        if (event.key === 'Tab') {
          log.push(event);
        }
      }, true);
    });
  }

  /**
   * Whether each Tab keydown recorded since {@link EditorListA11yPage#startTabKeyLog} had its default
   * action prevented. A prevented Tab runs no sequential focus navigation of the browser, so no element of
   * the page, a list's scroll holder included, can take the focus from it.
   */
  async tabKeysDefaultPrevented(): Promise<boolean[]> {
    return this.page.evaluate(() => (window as unknown as { htTabKeyLog: KeyboardEvent[] }).htTabKeyLog
      .map(event => event.defaultPrevented));
  }

  /**
   * The number of editor lists the browser renders: `checkVisibility()` is false for an element under
   * `display: none`, and such an element is never focusable. `0` means no list's scroll holder can take
   * the focus, whatever its `tabindex`.
   */
  async displayedListCount(): Promise<number> {
    return this.list.displayedListCount();
  }

  /**
   * The open list of the editor's cell type, by its accessible name: a `grid` for the `handsontable`
   * editor, a `listbox` for the others.
   */
  openList(name: string): Locator {
    return this.cellType === 'handsontable' ? this.gridPopup(name) : this.listbox(name);
  }

  /**
   * Leaves a list long enough to scroll by every key a user has while it is open, on a fixture opened with
   * `longSource`: Tab with a choice highlighted, Shift+Tab with none, Tab after the wheel scrolled the
   * list, and Escape. After each key it asserts that the focus is on the cell the key leads to and that no
   * list is displayed, and at the end that the page's handlers prevented the default action of every Tab.
   * Together these leave the browser no moment to run its own sequential focus navigation while a list is
   * on screen, so no element of a list (a scrolling holder included) can be reached by Tab, whatever the
   * engine decides about the holders' own focusability.
   */
  async leaveScrollingListByEveryKey(): Promise<void> {
    const item = this.cellType === 'handsontable' ? 'gridcell' : 'option';

    await this.startTabKeyLog();

    // Tab from the field, with a choice highlighted.
    await this.openEditorAt(0, 0);
    await expect.poll(() => this.displayedListCount()).toBe(1);
    await this.page.keyboard.press('ArrowDown');
    await this.page.keyboard.press('Tab');
    await expect.poll(() => this.focusTarget()).toEqual({ cell: [0, 1] });
    expect(await this.displayedListCount()).toBe(0);

    // Shift+Tab from the field, with nothing highlighted.
    await this.openEditorAt(0, 1);
    await this.page.keyboard.press('Shift+Tab');
    await expect.poll(() => this.focusTarget()).toEqual({ cell: [0, 0] });
    expect(await this.displayedListCount()).toBe(0);

    // Tab after the wheel scrolled the list: the holder now scrolls and shows other rows.
    await this.openEditorAt(1, 0);
    await expect(this.drawnLabels(this.openList('A, row 2').getByRole(item)).first()).toHaveText('Al 001');
    await this.wheelOverList(400);
    await expect(this.openList('A, row 2').getByRole(item, { name: 'Al 001', exact: true })).toHaveCount(0);
    expect(await this.isFocusInList()).toBe(false);
    await this.page.keyboard.press('Tab');
    await expect.poll(() => this.focusTarget()).toEqual({ cell: [1, 1] });
    expect(await this.displayedListCount()).toBe(0);

    // Escape.
    await this.openEditorAt(1, 1);
    await expect.poll(() => this.displayedListCount()).toBe(1);
    await this.cancelEditor();
    expect(await this.displayedListCount()).toBe(0);

    expect(await this.tabKeysDefaultPrevented()).toEqual([true, true, true]);
  }

  /**
   * The value a data cell holds.
   */
  async dataAtCell(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as unknown as FixtureWindow).hot.getDataAtCell(r, c), [row, col]);
  }

  /**
   * Renders the active editor's list, as a theme change or a size update would.
   */
  async renderList(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as FixtureWindow).hot.getActiveEditor()!.htEditor.render();
    });
  }

  /**
   * Switches the grid to a theme other than the one it runs on, through `hot.useTheme()`, after the target
   * theme's stylesheet has loaded.
   */
  async switchToAnotherTheme(): Promise<void> {
    await this.page.evaluate(async() => {
      const { hot } = window as unknown as FixtureWindow;
      const current = hot.getCurrentThemeName();
      const target = ['ht-theme-main', 'ht-theme-horizon', 'ht-theme-classic'].find(name => name !== current)!;
      const link = document.createElement('link');

      link.rel = 'stylesheet';
      link.href = `/handsontable/styles/${target}.min.css`;
      await new Promise<void>((resolve, reject) => {
        link.onload = () => resolve();
        link.onerror = () => reject(new Error(`The stylesheet of ${target} did not load`));
        document.head.appendChild(link);
      });
      hot.useTheme(target);
    });
  }

  /**
   * Starts counting the draws of the grid (`afterRender`), so a step that should redraw it can prove it did.
   */
  async watchGridDraws(): Promise<void> {
    await this.page.evaluate(() => {
      const fixtureWindow = window as unknown as FixtureWindow;

      fixtureWindow.htGridDraws = 0;
      fixtureWindow.hot.addHook('afterRender', () => {
        fixtureWindow.htGridDraws! += 1;
      });
    });
  }

  /**
   * The draws of the grid since {@link EditorListA11yPage#watchGridDraws}.
   */
  async gridDrawCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).htGridDraws ?? 0);
  }

  /**
   * Starts counting the DOM mutations of the editor's list element (its children, attributes and text), so a
   * step that should leave a closed list alone can prove it did, and a step that changes an open one can
   * prove the observer sees the list's markup.
   */
  async watchListMutations(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as { htListMutations?: number, htListObserver?: MutationObserver };
      const list = document.querySelector('.ht-popup.ht-editor__list ul.ht-listbox');

      if (list === null) {
        throw new Error('The editor has no list to watch');
      }

      win.htListObserver?.disconnect();
      win.htListMutations = 0;
      win.htListObserver = new MutationObserver((records) => {
        win.htListMutations! += records.length;
      });
      win.htListObserver.observe(list, { childList: true, attributes: true, characterData: true, subtree: true });
    });
  }

  /**
   * The mutations of the list since {@link EditorListA11yPage#watchListMutations}. Reads the records still
   * queued, so a mutation that has not been delivered yet is counted.
   */
  async listMutationCount(): Promise<number> {
    return this.page.evaluate(() => {
      const win = window as unknown as { htListMutations?: number, htListObserver?: MutationObserver };
      const pending = win.htListObserver?.takeRecords().length ?? 0;

      win.htListMutations = (win.htListMutations ?? 0) + pending;

      return win.htListMutations;
    });
  }

  /**
   * Narrows the browser window by 40 pixels, the way a user resizing it does. The grid draws again on the
   * resize.
   */
  async narrowViewport(): Promise<void> {
    const size = this.page.viewportSize();

    if (size === null) {
      throw new Error('The page has no fixed viewport to narrow');
    }

    await this.page.setViewportSize({ width: size.width - 40, height: size.height });
  }

  /**
   * Adds a text input to the page, after the grid, and returns it: an element outside the grid a user can
   * move the focus to.
   */
  async addOutsideInput(): Promise<Locator> {
    await this.page.evaluate(() => {
      const input = document.createElement('input');

      input.type = 'text';
      input.setAttribute('data-testid', 'outside-input');
      input.setAttribute('aria-label', 'Outside input');
      document.body.appendChild(input);
    });

    return this.page.getByTestId('outside-input');
  }

  /**
   * Whether a cell is rendered, in the master table or in an overlay.
   */
  async isCellRendered(row: number, col: number): Promise<boolean> {
    return this.page.evaluate(([r, c]) => (window as unknown as {
      hot: { getCell(row: number, col: number, topmost: boolean): HTMLElement | null },
    }).hot.getCell(r, c, true) !== null, [row, col]);
  }

  /**
   * Scrolls the grid's master holder sideways to its end or back to its start, as a scrollbar drag does.
   * The caller waits for the render state it needs.
   */
  async scrollGridSideways(to: 'start' | 'end'): Promise<void> {
    await this.page.locator('[data-testid="grid"] .ht_master .wtHolder').first()
      .evaluate((holder: HTMLElement, target) => {
        holder.scrollLeft = target === 'end' ? holder.scrollWidth : 0;
      }, to);
  }

  /**
   * Whether the active editor's edited cell is rendered.
   */
  async isEditedCellRendered(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getActiveEditor()?.getEditedCell() != null);
  }

  /**
   * Scrolls the grid's master holder sideways to its end, as a scrollbar drag does, and waits until the
   * edited cell is no longer rendered.
   */
  async scrollGridToInlineEnd(): Promise<void> {
    await this.page.locator('[data-testid="grid"] .ht_master .wtHolder').first().evaluate((holder: HTMLElement) => {
      holder.scrollLeft = holder.scrollWidth;
    });
    await expect.poll(() => this.isEditedCellRendered()).toBe(false);
  }

  /**
   * Scrolls the grid's master holder back to its start, and waits until the edited cell is rendered again.
   */
  async scrollGridToInlineStart(): Promise<void> {
    await this.page.locator('[data-testid="grid"] .ht_master .wtHolder').first().evaluate((holder: HTMLElement) => {
      holder.scrollLeft = 0;
    });
    await expect.poll(() => this.isEditedCellRendered()).toBe(true);
  }

  /**
   * Turns the mouse wheel over the open list, as a user scrolling it does.
   */
  async wheelOverList(deltaY: number): Promise<void> {
    await this.list.hoverList();
    await this.page.mouse.wheel(0, deltaY);
  }
}
