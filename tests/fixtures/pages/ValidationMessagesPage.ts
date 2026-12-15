import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, BUNDLE_POLLING_MS, type Bundle } from '../bundle';

/**
 * Columns of the validation-messages fixture.
 */
export const COLUMN = {
  qty: 0,
  code: 1,
  note: 2,
  answer: 3,
  last: 4,
} as const;

/**
 * The in-page state the fixture keeps.
 */
interface ValidationMessagesWindow {
  htValidated?: boolean;
  htPageKeys: Array<{ key: string, defaultPrevented: boolean }>;
  htFocusDescriptions: Array<{ testId: string | null, descriptions: Array<string | null> }>;
  hot2: {
    selectCell(row: number, col: number): void;
    getSelectedLast(): number[] | undefined;
  };
  hot: {
    selectCell(row: number, col: number): void;
    getSelectedLast(): number[] | undefined;
    addHookOnce(name: string, callback: () => void): void;
    setCellMeta(row: number, col: number, key: string, value: unknown): void;
    render(): void;
    getActiveEditor(): { isOpened(): boolean } | undefined;
    getCellMeta(row: number, col: number): Record<string, unknown>;
    getDataAtCell(row: number, col: number): unknown;
    setDataAtCell(row: number, col: number, value: unknown): void;
    scrollViewportTo(options: { row?: number, col?: number, verticalSnap?: 'top' | 'bottom' }): boolean;
    view: { getFirstRenderedVisibleRow(): number | null };
  };
}

/**
 * Page Object for the validation-messages fixture: a grid with `validationMessages` on, invalid cells
 * validated on load, a column whose validator passes a message, a column that takes it from the
 * `validationMessage` option, and an `allowInvalid: false` column.
 */
export class ValidationMessagesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Navigate to the fixture and wait until its cells are validated.
   *
   * @param options.direction `rtl` builds a right-to-left grid.
   * @param options.messages `off` passes `validationMessages: false`, `default` leaves the option out.
   * @param options.shadow `on` renders the grid inside an open shadow root.
   * @param options.fixedStart `1` freezes the first column.
   * @param options.second `on` adds a second grid below the first.
   * @param options.menus `all` turns on the context menu, the column menu, and Filters; `dropdown` turns on the
   * column menu alone.
   */
  async goto(options: {
    direction?: 'ltr' | 'rtl',
    messages?: 'on' | 'off' | 'default',
    shadow?: 'on' | 'off',
    fixedStart?: 0 | 1,
    second?: 'on' | 'off',
    menus?: 'off' | 'all' | 'dropdown',
  } = {}): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/validation-messages.html?theme=${this.theme}&bundle=${this.bundle}` +
      `&direction=${options.direction ?? 'ltr'}&messages=${options.messages ?? 'on'}` +
      `&shadow=${options.shadow ?? 'off'}&fixedStart=${options.fixedStart ?? 0}&second=${options.second ?? 'off'}` +
      `&menus=${options.menus ?? 'off'}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await this.page.waitForFunction(
      () => (window as unknown as ValidationMessagesWindow).htValidated === true,
      undefined,
      { polling: BUNDLE_POLLING_MS },
    );
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell of the master table, by visual row and column.
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId('grid').locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * A data cell of the frozen start columns, by visual row and column: the cell drawn over the master one.
   */
  frozenCell(row: number, col: number): Locator {
    return this.page.getByTestId('grid').locator('.ht_clone_inline_start').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * A data cell of the second grid's master table, by visual row and column.
   */
  secondGridCell(row: number, col: number): Locator {
    return this.page.getByTestId('grid-2').locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The menu that is open: the context menu or the column menu.
   */
  openMenu(): Locator {
    return this.page.locator('.htContextMenu:visible, .htDropdownMenu:visible').first();
  }

  /**
   * The cell the first grid's selection is on: its visual row and column.
   */
  async selectedCell(): Promise<number[]> {
    return this.page.evaluate(() => {
      const last = (window as unknown as ValidationMessagesWindow).hot.getSelectedLast() ?? [];

      return last.slice(0, 2);
    });
  }

  /**
   * The validation message popup.
   */
  popup(): Locator {
    return this.page.locator('.htValidationMessage');
  }

  /**
   * The validation message popups that are shown, of every grid on the page.
   */
  shownPopups(): Locator {
    return this.page.locator('.htValidationMessage:not([hidden])');
  }

  /**
   * The popup's title.
   */
  popupTitle(): Locator {
    return this.popup().locator('.htValidationMessage__title');
  }

  /**
   * Resolves a CSS color value in the popup's container, where the theme class applies, and returns its
   * computed `rgb()` form.
   */
  async resolvePopupColor(value: string): Promise<string> {
    return this.popup().evaluate((popup, color) => {
      const probe = popup.ownerDocument.createElement('span');

      probe.style.color = color;
      popup.parentElement!.appendChild(probe);

      const resolved = getComputedStyle(probe).color;

      probe.remove();

      return resolved;
    }, value);
  }

  /**
   * The popup's message.
   */
  popupMessage(): Locator {
    return this.popup().locator('.htValidationMessage__message');
  }

  /**
   * The text editor's field.
   */
  textField(): Locator {
    return this.page.locator('textarea.handsontableInput');
  }

  /**
   * Selects a cell through the API, which hands the grid the keyboard.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as ValidationMessagesWindow).hot.selectCell(r, c);
    }, [row, col]);
  }

  /**
   * Selects a cell of the second grid through the API, which hands that grid the keyboard.
   */
  async selectSecondGridCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as ValidationMessagesWindow).hot2.selectCell(r, c);
    }, [row, col]);
  }

  /**
   * Makes the first grid select a cell of the second grid through the API from its next `afterSelection` hook.
   */
  async selectSecondGridCellOnNextSelection(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      const win = window as unknown as ValidationMessagesWindow;

      win.hot.addHookOnce('afterSelection', () => win.hot2.selectCell(r, c));
    }, [row, col]);
  }

  /**
   * The last selected cell of the second grid, as `[row, column]`.
   */
  async secondGridSelectedCell(): Promise<number[]> {
    return this.page.evaluate(() => {
      const selected = (window as unknown as ValidationMessagesWindow).hot2.getSelectedLast();

      return selected ? selected.slice(0, 2) : [];
    });
  }

  /**
   * Whether the cell editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => {
      return (window as unknown as ValidationMessagesWindow).hot.getActiveEditor()?.isOpened() ?? false;
    });
  }

  /**
   * The message and its title the cell meta holds.
   */
  async invalidReason(row: number, col: number): Promise<{ reason: unknown, title: unknown }> {
    return this.page.evaluate(([r, c]) => {
      const meta = (window as unknown as ValidationMessagesWindow).hot.getCellMeta(r, c);

      return { reason: meta.invalidReason, title: meta.invalidReasonTitle };
    }, [row, col]);
  }

  /**
   * Writes a new message to the cell meta and renders the grid, as a validation that finds a new reason does.
   */
  async replaceInvalidReasonAndRender(row: number, col: number, reason: string): Promise<void> {
    await this.page.evaluate(([r, c, text]) => {
      const { hot } = window as unknown as ValidationMessagesWindow;

      hot.setCellMeta(r as number, c as number, 'invalidReason', text);
      hot.render();
    }, [row, col, reason] as const);
  }

  /**
   * Adds a text field before the grid and one after it, so a Tab from the first or a Shift+Tab from the second
   * enters the grid.
   */
  async addFieldsAroundGrid(): Promise<{ above: Locator, below: Locator }> {
    await this.page.evaluate(() => {
      const host = document.querySelector('[data-testid="grid-host"]')!;
      const above = document.createElement('input');
      const below = document.createElement('input');

      above.setAttribute('data-testid', 'field-above');
      above.setAttribute('aria-label', 'Field above');
      below.setAttribute('data-testid', 'field-below');
      below.setAttribute('aria-label', 'Field below');
      host.before(above);
      host.after(below);
    });

    return { above: this.page.getByTestId('field-above'), below: this.page.getByTestId('field-below') };
  }

  /**
   * Writes a value into a cell through the API and waits until the cell's validator has marked it invalid.
   */
  async setInvalidValue(row: number, col: number, value: unknown): Promise<void> {
    await this.page.evaluate(([r, c, v]) => {
      (window as unknown as ValidationMessagesWindow).hot.setDataAtCell(r as number, c as number, v);
    }, [row, col, value]);
    await expect.poll(() => this.page.evaluate(([r, c]) => (
      (window as unknown as ValidationMessagesWindow).hot.getCellMeta(r, c).valid
    ), [row, col])).toBe(false);
  }

  /**
   * The value of a cell.
   */
  async valueAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => {
      return (window as unknown as ValidationMessagesWindow).hot.getDataAtCell(r, c);
    }, [row, col]);
  }

  /**
   * Stops the fake clock `recordAnnouncements()` installed. `page.clock.install()` leaves it running with the wall
   * clock, so the hover delay and the hide delay also passed while a slow step ran, and a popup opened or closed
   * before the test ran the clock. Paused, only `page.clock.runFor()` moves the delays. The pause lands a minute
   * ahead of the page's time, as `sheets-bar-touch-menus.spec.ts` does: the clock keeps running until the call
   * arrives, and a point it has already passed is refused.
   */
  async pauseClock(): Promise<void> {
    const now = await this.page.evaluate(() => Date.now());

    await this.page.clock.pauseAt(now + 60_000);
  }

  /**
   * Every `keydown` that reached the page's document, in order.
   */
  async pageKeys(): Promise<Array<{ key: string, defaultPrevented: boolean }>> {
    return this.page.evaluate(() => [...(window as unknown as ValidationMessagesWindow).htPageKeys]);
  }

  /**
   * Starts recording, for every element that gets the focus, its `data-testid` and the texts its `aria-describedby`
   * names at the moment the focus arrives, before a later step can change them.
   */
  async recordDescriptionsOnFocus(): Promise<void> {
    await this.page.evaluate(() => {
      const target = window as unknown as ValidationMessagesWindow;

      target.htFocusDescriptions = [];
      document.addEventListener('focusin', (event) => {
        const element = event.target as HTMLElement;
        const root = element.getRootNode() as Document | ShadowRoot;

        target.htFocusDescriptions.push({
          testId: element.getAttribute('data-testid'),
          descriptions: (element.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id !== '')
            .map(id => root.getElementById(id)?.textContent ?? null),
        });
      }, true);
    });
  }

  /**
   * What `recordDescriptionsOnFocus()` recorded, in order.
   */
  async descriptionsOnFocus(): Promise<Array<{ testId: string | null, descriptions: Array<string | null> }>> {
    return this.page.evaluate(() => [...(window as unknown as ValidationMessagesWindow).htFocusDescriptions]);
  }

  /**
   * The text of the element the last token of a cell's `aria-describedby` names (the copy of the message), looked
   * up in the tree the cell is in (its document, or its shadow root), or `null` when the cell names none or the id
   * does not resolve there.
   */
  async messageCopyTextOf(cell: Locator): Promise<string | null> {
    return cell.evaluate((td) => {
      const id = (td.getAttribute('aria-describedby') ?? '').split(' ').filter(token => token !== '').at(-1);
      const root = td.getRootNode() as Document | ShadowRoot;

      return id ? (root.getElementById(id)?.textContent ?? null) : null;
    });
  }

  /**
   * Whether the element the last token of a cell's `aria-describedby` names is hidden from assistive technology
   * (`hidden`, or no box because of `display: none`), or `null` when the token names nothing in the cell's tree.
   */
  async isMessageCopyHidden(cell: Locator): Promise<boolean | null> {
    return cell.evaluate((td) => {
      const id = (td.getAttribute('aria-describedby') ?? '').split(' ').filter(token => token !== '').at(-1);
      const root = td.getRootNode() as Document | ShadowRoot;
      const element = id ? root.getElementById(id) : null;

      if (!element) {
        return null;
      }

      return (element as HTMLElement).hidden || getComputedStyle(element).display === 'none';
    });
  }

  /**
   * The texts of the elements a cell's `aria-describedby` names, looked up in the tree the cell is in; a token
   * that does not resolve there reads `null`.
   */
  async describedByTextsOf(cell: Locator): Promise<Array<string | null>> {
    return cell.evaluate((td) => {
      const root = td.getRootNode() as Document | ShadowRoot;

      return (td.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id !== '')
        .map(id => root.getElementById(id)?.textContent ?? null);
    });
  }

  /**
   * Scrolls the window by a number of pixels and resolves once the window's `scroll` event has reached the
   * window, so every listener the grid added for it has run.
   */
  async scrollWindowAndWaitForEvent(pixels: number): Promise<void> {
    await this.page.evaluate(px => new Promise<void>((resolve) => {
      window.addEventListener('scroll', () => resolve(), { once: true });
      window.scrollBy(0, px);
    }), pixels);
  }

  /**
   * Reads the viewport top of the popup and of a cell in one evaluation, also for a cell outside the window.
   */
  async popupAndCellTops(row: number, col: number): Promise<{ popup: number; cell: number }> {
    return this.page.evaluate(([r, c]) => {
      const popup = document.querySelector('.htValidationMessage') as HTMLElement;
      const cell = document.querySelector(`[data-testid="grid"] .ht_master [data-testid="cell-${r}-${c}"]`) as HTMLElement;

      return { popup: popup.getBoundingClientRect().top, cell: cell.getBoundingClientRect().top };
    }, [row, col]);
  }

  /**
   * Tells whether any part of the cell lies inside the window's viewport.
   */
  async isCellInWindow(row: number, col: number): Promise<boolean> {
    return this.cell(row, col).evaluate((td) => {
      const rect = td.getBoundingClientRect();

      return rect.bottom > 0 && rect.top < window.innerHeight;
    });
  }

  /**
   * Scrolls the window by a number of pixels and waits for the scroll.
   */
  async scrollWindowBy(pixels: number): Promise<void> {
    const before = await this.page.evaluate(() => window.scrollY);

    await this.page.evaluate((px) => {
      window.scrollBy(0, px);
    }, pixels);
    await expect.poll(() => this.page.evaluate(() => window.scrollY)).toBe(before + pixels);
  }

  /**
   * Scrolls the grid's holder down until the first rendered row is past the given one, and waits for
   * that draw.
   */
  async scrollGridPastRow(row: number): Promise<void> {
    await this.page.evaluate((r) => {
      (window as unknown as ValidationMessagesWindow).hot.scrollViewportTo({ row: r + 20, verticalSnap: 'top' });
    }, row);
    await expect.poll(() => this.page.evaluate(() => {
      return (window as unknown as ValidationMessagesWindow).hot.view.getFirstRenderedVisibleRow() ?? -1;
    })).toBeGreaterThan(row);
  }

  /**
   * Scrolls the grid's holder by a few pixels, keeping the first rows rendered, and waits for the scroll.
   */
  async nudgeGridScroll(pixels: number): Promise<void> {
    await this.page.locator('.ht_master .wtHolder').evaluate((holder, px) => {
      holder.scrollTop += px;
    }, pixels);
    await expect.poll(() => this.page.locator('.ht_master .wtHolder').evaluate(holder => holder.scrollTop))
      .toBeGreaterThan(0);
  }
}
