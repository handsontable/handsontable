import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';

/**
 * The fixture's options, the visual suite's `/dialog-demo` route params by another name. Each one is
 * left out of the URL when omitted, so the fixture's own default applies.
 */
export interface DialogOptions {
  background?: 'solid' | 'semi-transparent';
  contentBackground?: boolean;
  template?: 'confirm';
  focus?: boolean;
  dir?: 'ltr' | 'rtl';
}

/**
 * A box in viewport coordinates, as `getBoundingClientRect()` reports it.
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Everything a dialog test compares, read in one evaluation so no read straddles a render.
 */
export interface DialogGeometry {
  dialog: Box;
  root: Box;
  content: Box;
  backdropAlpha: number;
  /**
   * The theme's `--ht-dialog-semi-transparent-background-opacity`, as a fraction (`80%` is `0.8`).
   */
  semiTransparentOpacity: number;
  contentAlpha: number;
  /**
   * The dialog's top border color, and the theme's `--ht-accent-color` read through a probe element in
   * the same evaluation, as the browser resolves both.
   */
  borderColor: string;
  accentColor: string;
  /**
   * Whether the focus is on one of the dialog's focus catchers.
   */
  focusOnCatcher: boolean;
  contentHasBackgroundClass: boolean;
  dir: string | null;
  direction: string;
  /**
   * The heading's text, as the browser laid its glyphs out (a `Range` box, not the block's box, so
   * it moves with `text-align`), next to the heading block it sits in. `null` on the confirm template.
   */
  headingText: Box | null;
  headingBlock: Box | null;
  /**
   * The element at the center of the grid's root, which the open dialog must be.
   */
  hitInsideDialog: boolean;
}

/**
 * Page object for `fixtures/demo/dialog-states.html`, the dialog laid out as the visual suite's
 * `/dialog-demo` route lays it out.
 */
export class DialogStatesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly dialog: Locator;
  readonly inputBefore: Locator;
  readonly inputAfter: Locator;
  readonly title: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.dialog = page.locator('.ht-dialog');
    this.inputBefore = page.getByTestId('input-before');
    this.inputAfter = page.getByTestId('input-after');
    this.title = this.dialog.locator('.ht-dialog__title');
  }

  /**
   * Opens the fixture with the given options and waits for the dialog it shows on load.
   *
   * @param {DialogOptions} options The fixture's options.
   */
  async goto(options: DialogOptions = {}): Promise<void> {
    const params = new URLSearchParams({ theme: this.theme, bundle: this.bundle });

    if (options.background) {
      params.set('background', options.background);
    }
    if (options.contentBackground !== undefined) {
      params.set('contentbackground', options.contentBackground ? '1' : '0');
    }
    if (options.template) {
      params.set('template', options.template);
    }
    if (options.focus !== undefined) {
      params.set('focus', options.focus ? '1' : '0');
    }
    if (options.dir) {
      params.set('dir', options.dir);
    }

    await this.page.goto(`/tests/fixtures/demo/dialog-states.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.dialog).toHaveClass(/\bht-dialog--show\b/);
  }

  /**
   * A control inside the dialog's content, by its fixture test id (`dialog-input-1`, `dialog-input-2`).
   *
   * @param {string} testId The control's `data-testid`.
   * @returns {Locator}
   */
  dialogControl(testId: string): Locator {
    return this.dialog.getByTestId(testId);
  }

  /**
   * A button of the dialog, by its label.
   *
   * @param {string} name The button's text.
   * @returns {Locator}
   */
  button(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true });
  }

  /**
   * A body cell of the grid's master table, by its visual row and column.
   *
   * @param {number} row The row index.
   * @param {number} column The column index.
   * @returns {Locator}
   */
  cell(row: number, column: number): Locator {
    return this.page.locator('.ht_master .htCore tbody tr').nth(row).locator('td').nth(column);
  }

  /**
   * Shows the dialog again through the plugin's API.
   */
  async show(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as { hot: { getPlugin(name: string): { show(): void } } })
      .hot.getPlugin('dialog').show());
    await expect(this.dialog).toHaveClass(/\bht-dialog--show\b/);
  }

  /**
   * Shows a confirm dialog through `showConfirm()`, whose Cancel and OK buttons sit in that order. Both
   * buttons close the dialog, as an application's callbacks do, so they are its keyboard exit.
   */
  async showConfirm(): Promise<void> {
    await this.page.evaluate(() => {
      const dialog = (window as unknown as {
        hot: { getPlugin(name: string): { hide(): void; showConfirm(message: string, onOk: () => void, onCancel: () => void): void } };
      }).hot.getPlugin('dialog');

      dialog.showConfirm('Confirm', () => dialog.hide(), () => dialog.hide());
    });
    await expect(this.dialog).toHaveClass(/\bht-dialog--show\b/);
  }

  /**
   * Hides the dialog the fixture shows on load and clicks a cell, so the grid listens and the next dialog
   * takes the focus.
   */
  async prepareForNextDialog(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as { htHideDialog(): void }).htHideDialog());
    await expect(this.dialog).toBeHidden();
    await this.cell(1, 1).click();
  }

  /**
   * Prepares the grid for the next dialog (`prepareForNextDialog()`), then shows an alert through
   * `showAlert()` with no callback: its OK button does nothing when pressed.
   */
  async showAlertWithoutCallback(): Promise<void> {
    await this.prepareForNextDialog();
    await this.page.evaluate(() => (window as unknown as {
      hot: { getPlugin(name: string): { showAlert(message: string): void } };
    }).hot.getPlugin('dialog').showAlert('Saved'));
    await expect(this.dialog).toHaveClass(/\bht-dialog--show\b/);
  }

  /**
   * Replaces the shown dialog with one whose content holds only the given controls, in that order,
   * each carrying its `data-testid`. A `radio` control joins one radio group, the first of them checked;
   * a `tab-textarea` is a textarea that answers Tab itself: it inserts a tab character and prevents the
   * default, as a code editor does. An `editable` is a `contenteditable` div. A `shadow-inputs` control is a
   * web component whose open shadow root holds two inputs, `<testId>-1` and `<testId>-2`; a
   * `slotted-shadow` is one whose open shadow root holds a `<slot>` and then an input, `<testId>-inner`, and
   * whose own child is an input, `<testId>-light`: the browser visits the slotted input first, where the
   * dialog, which reads the light DOM after the shadow root, counts the inner input first. A `tabindex` sets
   * that attribute on the control.
   *
   * @param {Array<{tag: string, testId: string, tabindex?: number}>} controls The controls.
   * @param {{closable?: boolean}} [options] Dialog options to show it with.
   */
  async showControls(
    controls: {
      tag: 'input' | 'button' | 'radio' | 'tab-textarea' | 'editable' | 'shadow-inputs' | 'slotted-shadow' |
        'scroll-box';
      testId: string;
      tabindex?: number;
    }[],
    options: { closable?: boolean } = {},
  ): Promise<void> {
    await this.page.evaluate(({ list, dialogOptions }) => {
      const content = document.createElement('div');
      let hasCheckedRadio = false;

      list.forEach(({ tag, testId, tabindex }) => {
        let control: HTMLElement;

        if (tag === 'shadow-inputs') {
          control = document.createElement('span');

          const root = control.attachShadow({ mode: 'open' });

          [1, 2].forEach((index) => {
            const input = document.createElement('input');

            input.setAttribute('data-testid', `${testId}-${index}`);
            root.appendChild(input);
          });

        } else if (tag === 'slotted-shadow') {
          control = document.createElement('span');

          const root = control.attachShadow({ mode: 'open' });
          const inner = document.createElement('input');
          const light = document.createElement('input');

          inner.setAttribute('data-testid', `${testId}-inner`);
          root.append(document.createElement('slot'), inner);
          light.setAttribute('data-testid', `${testId}-light`);
          control.appendChild(light);

        } else if (tag === 'scroll-box') {
          // A box that overflows and holds nothing focusable: Chrome and Firefox make it a tab stop, Safari
          // neither visits it nor lets a script focus it.
          control = document.createElement('div');
          control.style.cssText = 'overflow: auto; width: 100px; height: 50px;';

          const tall = document.createElement('div');

          tall.style.height = '500px';
          tall.textContent = 'Long text';
          control.appendChild(tall);

        } else if (tag === 'editable') {
          control = document.createElement('div');
          control.contentEditable = 'true';
          control.textContent = 'Notes';

        } else if (tag === 'radio') {
          const radio = document.createElement('input');

          radio.type = 'radio';
          radio.name = 'dialog-radio-group';
          radio.checked = !hasCheckedRadio;
          hasCheckedRadio = true;
          control = radio;

        } else if (tag === 'tab-textarea') {
          const textarea = document.createElement('textarea');

          textarea.addEventListener('keydown', (event) => {
            if (event.key === 'Tab' && !event.shiftKey) {
              event.preventDefault();
              textarea.setRangeText('\t', textarea.selectionStart, textarea.selectionEnd, 'end');
            }
          });
          control = textarea;

        } else {
          control = document.createElement(tag);
        }

        control.setAttribute('data-testid', testId);

        if (tabindex !== undefined) {
          control.tabIndex = tabindex;
        }

        if (tag === 'button') {
          control.textContent = testId;
        }

        content.appendChild(control);
      });

      (window as unknown as { hot: { getPlugin(name: string): { show(options: object): void } } })
        .hot.getPlugin('dialog').show({ ...dialogOptions, content });
    }, { list: controls, dialogOptions: options });
    await expect(this.dialog).toHaveClass(/\bht-dialog--show\b/);
  }

  /**
   * Hides the dialog the fixture shows on load and puts a page button before the grid whose click handler
   * selects the first cell and opens a dialog, as an application toolbar does: `confirm` calls
   * `showConfirm()`, `closable-text` shows text-only content with `closable: true`.
   *
   * @param {'confirm' | 'closable-text'} kind The dialog the button opens.
   * @returns {Promise<Locator>} The button.
   */
  async addDialogOpener(kind: 'confirm' | 'closable-text'): Promise<Locator> {
    await this.page.evaluate((dialogKind) => {
      const hot = (window as unknown as { hot: {
        selectCell(row: number, column: number): void;
        getPlugin(name: string): {
          hide(): void;
          show(options: object): void;
          showConfirm(message: string, onOk: () => void, onCancel: () => void): void;
        };
      } }).hot;
      const dialog = hot.getPlugin('dialog');
      const button = document.createElement('button');

      dialog.hide();
      button.textContent = 'Open dialog';
      button.setAttribute('data-testid', 'dialog-opener');
      button.addEventListener('click', () => {
        hot.selectCell(0, 0);

        if (dialogKind === 'confirm') {
          dialog.showConfirm('Delete row?', () => dialog.hide(), () => dialog.hide());
        } else {
          dialog.show({ content: 'Saving changes', closable: true });
        }
      });
      document.querySelector('[data-testid="input-before"]')!.after(button);
    }, kind);
    await expect(this.dialog).toBeHidden();

    return this.page.getByTestId('dialog-opener');
  }

  /**
   * Hides the dialog the fixture shows on load and puts a page button before the grid. `select-cell` selects
   * cell (2, 2) from its click handler, as a toolbar button that hands the keyboard to the grid does.
   * `keep-focus` prevents the default of its `mousedown`, so a press leaves the focus where it was, and does
   * nothing on click.
   *
   * @param {'select-cell' | 'keep-focus'} kind What the button does.
   * @returns {Promise<Locator>} The button.
   */
  async addPageButton(kind: 'select-cell' | 'keep-focus'): Promise<Locator> {
    await this.page.evaluate((buttonKind) => {
      const hot = (window as unknown as { hot: {
        selectCell(row: number, column: number): void;
        getPlugin(name: string): { hide(): void };
      } }).hot;
      const button = document.createElement('button');

      hot.getPlugin('dialog').hide();
      button.textContent = buttonKind;
      button.setAttribute('data-testid', 'page-button');

      if (buttonKind === 'select-cell') {
        button.addEventListener('click', () => hot.selectCell(2, 2));
      } else {
        button.addEventListener('mousedown', event => event.preventDefault());
      }

      document.querySelector('[data-testid="input-before"]')!.after(button);
    }, kind);
    await expect(this.dialog).toBeHidden();

    return this.page.getByTestId('page-button');
  }

  /**
   * The `data-testid` of the deepest focused element, through open shadow roots, or `null`.
   *
   * @returns {Promise<string | null>}
   */
  async deepFocusedTestId(): Promise<string | null> {
    return this.page.evaluate(() => {
      let active = document.activeElement;

      while (active?.shadowRoot?.activeElement) {
        active = active.shadowRoot.activeElement;
      }

      return active?.getAttribute('data-testid') ?? null;
    });
  }

  /**
   * Starts counting `focusin` events on the page's own inputs, outside the dialog, so a test can prove that a
   * wrap never let the focus land on the page on its way.
   */
  async recordPageFocus(): Promise<void> {
    await this.page.evaluate(() => {
      const log: string[] = [];

      (window as unknown as { pageFocusLog: string[] }).pageFocusLog = log;
      document.addEventListener('focusin', (event) => {
        const target = event.target as HTMLElement;

        if (!target.closest('.ht-dialog') && !target.closest('.handsontable')) {
          log.push(target.getAttribute('data-testid') ?? target.tagName);
        }
      });
    });
  }

  /**
   * The page elements outside the dialog and the grid that took the focus since
   * {@link DialogStatesPage#recordPageFocus}, read after two animation frames.
   *
   * @returns {Promise<string[]>}
   */
  async settledPageFocusLog(): Promise<string[]> {
    return this.page.evaluate(async() => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      return [...(window as unknown as { pageFocusLog: string[] }).pageFocusLog];
    });
  }

  /**
   * Whether the grid listens to the keyboard, as `isListening()` reports it.
   *
   * @returns {Promise<boolean>}
   */
  async isListening(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as { hot: { isListening(): boolean } }).hot.isListening());
  }

  /**
   * The value of a control inside the dialog's content.
   *
   * @param {string} testId The control's `data-testid`.
   * @returns {Promise<string>}
   */
  async controlValue(testId: string): Promise<string> {
    return this.dialogControl(testId).inputValue();
  }

  /**
   * Whether the focused element sits inside the dialog, read after two animation frames so a focus move
   * queued by the last key press has landed.
   *
   * @returns {Promise<boolean>}
   */
  async settledFocusIsInsideDialog(): Promise<boolean> {
    return this.page.evaluate(async() => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      return document.querySelector('.ht-dialog')!.contains(document.activeElement);
    });
  }

  /**
   * The grid's selection, as `getSelected()` returns it.
   *
   * @returns {Promise<number[][] | undefined>}
   */
  async selected(): Promise<number[][] | undefined> {
    return this.page.evaluate(() => (window as unknown as { hot: { getSelected(): number[][] | undefined } })
      .hot.getSelected());
  }

  /**
   * Whether the plugin reports the dialog as shown.
   *
   * @returns {Promise<boolean>}
   */
  async isVisible(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as { hot: { getPlugin(name: string): { isVisible(): boolean } } })
      .hot.getPlugin('dialog').isVisible());
  }

  /**
   * The name of the shortcut context the grid's keyboard goes to.
   *
   * @returns {Promise<string>}
   */
  async activeShortcutContext(): Promise<string> {
    return this.page.evaluate(() => (window as unknown as {
      hot: { getShortcutManager(): { getActiveContextName(): string } };
    }).hot.getShortcutManager().getActiveContextName());
  }

  /**
   * Starts recording the `dialogFocusNextElement` and `dialogFocusPreviousElement` hooks. Each run adds
   * one entry, `<hook>:<test id of document.activeElement at that moment>`, to `window.htFocusHookLog`.
   */
  async recordFocusHooks(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as {
        htFocusHookLog: string[];
        hot: { addHook(name: string, callback: () => void): void };
      };
      const record = (hook: string) => (...args: unknown[]) => {
        const active = document.activeElement as HTMLElement | null;

        win.htFocusHookLog.push(`${hook}:${active?.dataset.testid ?? active?.tagName}:${args.length} args`);
      };

      win.htFocusHookLog = [];
      win.hot.addHook('dialogFocusNextElement', record('next'));
      win.hot.addHook('dialogFocusPreviousElement', record('previous'));
    });
  }

  /**
   * The entries `recordFocusHooks()` collected so far.
   *
   * @returns {Promise<string[]>}
   */
  async focusHookLog(): Promise<string[]> {
    return this.page.evaluate(() => (window as unknown as { htFocusHookLog: string[] }).htFocusHookLog);
  }

  /**
   * The entries `recordFocusHooks()` collected, read after two animation frames in one evaluation, so a hook
   * run queued by the last press and arriving late is in the log. Use it only beside a polled read of the same
   * log, which proves the expected entries arrived.
   *
   * @returns {Promise<string[]>}
   */
  async settledFocusHookLog(): Promise<string[]> {
    return this.page.evaluate(async() => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      return (window as unknown as { htFocusHookLog: string[] }).htFocusHookLog.slice();
    });
  }

  /**
   * Whether nothing on the page holds the focus (`document.activeElement` is the body).
   *
   * @returns {Promise<boolean>}
   */
  async focusIsOnBody(): Promise<boolean> {
    return this.page.evaluate(() => document.activeElement === document.body);
  }

  /**
   * Reads the dialog, the grid's root and the content box in one evaluation.
   *
   * @returns {Promise<DialogGeometry>}
   */
  async geometry(): Promise<DialogGeometry> {
    return this.page.evaluate(() => {
      const box = (rect: DOMRect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
      // `rgb()` or `rgba()`, or the `color(srgb r g b / a)` form a `color-mix()` resolves to.
      const alphaOf = (color: string) => {
        const slash = color.match(/\/\s*([\d.]+)\s*\)$/);

        if (slash) {
          return Number(slash[1]);
        }

        const rgba = color.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/);

        return rgba ? Number(rgba[1]) : 1;
      };
      const hot = (window as unknown as { hot: { rootElement: HTMLElement } }).hot;
      const dialog = document.querySelector('.ht-dialog') as HTMLElement;
      const content = dialog.querySelector('.ht-dialog__content') as HTMLElement;
      const heading = dialog.querySelector('h6');
      let headingText = null;

      if (heading?.firstChild) {
        const range = document.createRange();

        range.selectNodeContents(heading.firstChild);
        headingText = box(range.getBoundingClientRect());
      }

      const probe = document.createElement('span');

      probe.style.color = 'var(--ht-accent-color)';
      dialog.appendChild(probe);

      const accentColor = getComputedStyle(probe).color;

      probe.remove();

      const root = hot.rootElement.getBoundingClientRect();
      const opacity = getComputedStyle(dialog).getPropertyValue('--ht-dialog-semi-transparent-background-opacity').trim();
      const hit = document.elementFromPoint((root.left + root.right) / 2, (root.top + root.bottom) / 2);

      return {
        dialog: box(dialog.getBoundingClientRect()),
        root: box(root),
        content: box(content.getBoundingClientRect()),
        backdropAlpha: alphaOf(getComputedStyle(dialog).backgroundColor),
        semiTransparentOpacity: opacity.endsWith('%') ? Number.parseFloat(opacity) / 100 : Number.parseFloat(opacity),
        contentAlpha: alphaOf(getComputedStyle(content).backgroundColor),
        borderColor: getComputedStyle(dialog).borderTopColor,
        accentColor,
        focusOnCatcher: document.activeElement instanceof HTMLElement
          && dialog.contains(document.activeElement) && document.activeElement.classList.contains('htFocusCatcher'),
        contentHasBackgroundClass: content.classList.contains('ht-dialog__content--background'),
        dir: dialog.getAttribute('dir'),
        direction: getComputedStyle(content).direction,
        headingText,
        headingBlock: heading ? box(heading.getBoundingClientRect()) : null,
        hitInsideDialog: hit !== null && dialog.contains(hit),
      };
    });
  }
}
