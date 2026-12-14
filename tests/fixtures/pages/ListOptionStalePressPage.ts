import { type Page } from '@playwright/test';
import { type Bundle } from '../bundle';
import { UiHostPage, type UiHostWindow } from './UiHostPage';

/**
 * One query the grid's `source` function received and holds until the spec answers it.
 */
export interface HeldQuery {
  /**
   * The text the list was queried with.
   */
  query: string;
  /**
   * Whether the spec has answered it.
   */
  answered: boolean;
}

interface HeldSourceWindow extends UiHostWindow {
  htHeldQueries: { query: string, answered: boolean, process(choices: string[]): void }[];
  hot: { getDataAtCell(row: number, col: number): unknown };
}

/**
 * Page object for an `autocomplete` column whose `source` is a function that answers only when the spec
 * says so, so a spec can hold a press on an option while a query is answered with a different list. It
 * builds the grid in the plain host of `demo/ui-host.html` and reads the list through `combobox()`.
 */
export class ListOptionStalePressPage extends UiHostPage {
  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, 'plain', theme, bundle);
  }

  /**
   * Builds a one-column, non-strict `autocomplete` grid with two empty rows. Its `source` records each
   * query and calls back only through {@link ListOptionStalePressPage#answerQuery}.
   */
  async buildGridWithHeldSource(): Promise<void> {
    await this.buildGridWith(async() => {
      const win = window as unknown as HeldSourceWindow;

      win.htHeldQueries = [];

      await win.buildGrid({
        data: [[''], ['']],
        columns: [{
          type: 'autocomplete',
          strict: false,
          source: (query: string, process: (choices: string[]) => void) => {
            win.htHeldQueries.push({ query, answered: false, process });
          },
        }],
      });
    });
  }

  /**
   * The queries the `source` received so far, in order.
   *
   * @returns {Promise<HeldQuery[]>} Each query and whether it was answered.
   */
  async heldQueries(): Promise<HeldQuery[]> {
    return this.page.evaluate(() => (window as unknown as HeldSourceWindow).htHeldQueries
      .map(({ query, answered }) => ({ query, answered })));
  }

  /**
   * Answers one held query with a list of choices.
   *
   * @param {number} index The position of the query in {@link ListOptionStalePressPage#heldQueries}.
   * @param {string[]} choices The choices to answer with.
   */
  async answerQuery(index: number, choices: string[]): Promise<void> {
    await this.page.evaluate(([position, answer]) => {
      const held = (window as unknown as HeldSourceWindow).htHeldQueries[position as number];

      held.answered = true;
      held.process(answer as string[]);
    }, [index, choices]);
  }

  /**
   * Moves the pointer over an option and presses the left button there, keeping it down.
   *
   * @param {string} label The option's label.
   */
  async pressOption(label: string): Promise<void> {
    await this.combobox().hoverOption(label);
    await this.page.mouse.down();
  }

  /**
   * Releases the left button where the pointer is.
   */
  async releasePointer(): Promise<void> {
    await this.page.mouse.up();
  }

  /**
   * The value a cell holds, read through `getDataAtCell()`.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>} The value.
   */
  async valueOf(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as unknown as HeldSourceWindow).hot
      .getDataAtCell(r, c), [row, col]);
  }
}
