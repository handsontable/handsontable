import { type Page } from '@playwright/test';
import { type Bundle } from '../bundle';
import { AutocompleteEditorGridPage } from './AutocompleteEditorGridPage';
import { type UiHostWindow } from './UiHostPage';

/**
 * How a `source` answers: an array, or a function that answers at once.
 */
export type SourceKind = 'array' | 'function';

interface ChoiceGridWindow extends UiHostWindow {
  htRecord(name: string, payload?: unknown): void;
  hot: unknown;
}

interface ChoiceListWindow {
  Handsontable: {
    editors: {
      AutocompleteEditor: {
        prototype: {
          updateChoicesList(choices: unknown[]): void;
          beginEditing(newInitialValue?: unknown, event?: Event): void;
        };
      };
    };
  };
  hot: {
    getActiveEditor(): { updateChoicesList(choices: unknown[]): void } | undefined;
  };
  htChoiceListUpdates?: number;
  htBeginEditingCalls?: number;
}

/**
 * Page object for the `autocomplete` editor specs that count how often the editor refreshes its list and
 * how often it begins editing, and call its public `updateChoicesList()`. It extends
 * `AutocompleteEditorGridPage` and reads the grid and its active editor through their public API. Where the
 * editor's box and its list stand is the job of `AutocompleteEditorPlacementPage`.
 */
export class AutocompleteEditorListPage extends AutocompleteEditorGridPage {
  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, theme, bundle);
  }

  /**
   * Builds a one column `autocomplete` grid with an empty first column, whose `source` is an array or a
   * function that answers at once, so a spec runs one scenario over both kinds. A function source records
   * each call as `source` with the row and column it was called for and whether its `this` holds the
   * grid; every change the grid applies after its data loaded is recorded as `afterChange`. Both are read
   * with `recorded()`.
   *
   * @param {SourceKind} kind The kind of `source`.
   * @param {Array<string|number>} choices The choices the source answers.
   */
  async buildChoiceGrid(kind: SourceKind, choices: Array<string | number>): Promise<void> {
    await this.installRecorder();
    await this.buildGridWith(async({ sourceKind, answers }) => {
      const win = window as unknown as ChoiceGridWindow;

      await win.buildGrid({
        columns: [{
          editor: 'autocomplete',
          source: sourceKind === 'array' ? answers : function(this: { row: number, col: number, instance: unknown },
            _query: string, process: (values: unknown[]) => void) {
            win.htRecord('source', { row: this.row, col: this.col, ownInstance: this.instance === win.hot });
            process(answers);
          },
        }],
        afterChange(changes: unknown, source: string) {
          if (source !== 'loadData') {
            win.htRecord('afterChange', changes);
          }
        },
      });
    }, { sourceKind: kind, answers: choices });
  }

  /**
   * Starts counting the calls to `updateChoicesList()`, the method every editor's list refresh goes
   * through. Call it after `goto()` and before the grid is built.
   */
  async trackChoiceListUpdates(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as ChoiceListWindow;
      const proto = win.Handsontable.editors.AutocompleteEditor.prototype;
      const original = proto.updateChoicesList;

      win.htChoiceListUpdates = 0;
      proto.updateChoicesList = function(choices: unknown[]) {
        win.htChoiceListUpdates = (win.htChoiceListUpdates ?? 0) + 1;

        return original.call(this, choices);
      };
    });
  }

  /**
   * How many times the editor refreshed its list since `trackChoiceListUpdates()`.
   *
   * @returns {Promise<number>} The count.
   */
  async choiceListUpdates(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as ChoiceListWindow).htChoiceListUpdates ?? 0);
  }

  /**
   * Hands an array to the active editor's public `updateChoicesList()` and returns the array as the
   * editor left it, so a spec can tell whether the editor reordered the caller's data.
   *
   * @param {string[]} choices The array to hand over.
   * @returns {Promise<string[]>} The same array after the call.
   */
  async updateChoicesListWith(choices: string[]): Promise<string[]> {
    return this.page.evaluate((own) => {
      (window as unknown as ChoiceListWindow).hot.getActiveEditor()!.updateChoicesList(own);

      return own;
    }, choices);
  }

  /**
   * Starts counting the calls to the editor's `beginEditing()`, the method every way of opening an
   * editor goes through (Enter, F2, a double click, a typed character). The count includes a call that
   * the editor ignores because it is already editing, so a duplicate call shows. Call it after `goto()`
   * and before the grid is built.
   */
  async trackBeginEditing(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as ChoiceListWindow;
      const proto = win.Handsontable.editors.AutocompleteEditor.prototype;
      const original = proto.beginEditing;

      win.htBeginEditingCalls = 0;
      proto.beginEditing = function(newInitialValue?: unknown, event?: Event) {
        win.htBeginEditingCalls = (win.htBeginEditingCalls ?? 0) + 1;

        return original.call(this, newInitialValue, event);
      };
    });
  }

  /**
   * How many times the editor was asked to begin editing since `trackBeginEditing()`.
   *
   * @returns {Promise<number>} The count.
   */
  async beginEditingCalls(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as ChoiceListWindow).htBeginEditingCalls ?? 0);
  }
}
