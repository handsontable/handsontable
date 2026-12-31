export type A11yState =
  | 'none'
  | 'context-menu'
  | 'context-menu-submenu'
  | 'dropdown-menu'
  | 'editor'
  | 'editor-no-match'
  | 'comment'
  | 'data-provider'
  | 'selection'
  | 'selection-key'
  | 'selection-hover'
  | 'async-pending'
  | 'pending-changes'
  | 'formula-suggestions'
  | 'formula-function-help'
  | 'formula-error-range'
  | 'formula-named-suggestion'
  | 'header-editor';


export interface A11yPage {
  /** The page's name in the baseline and the summary: a kebab-case slug naming the surface. */
  id: string;
  /** The file under `tests/fixtures/demo/`. */
  fixture: string;
  /** Extra query parameters, appended after the theme. */
  query?: string;
  /**
   * A preset of `tests/fixtures/licenseTiers.ts` whose made-up tiers and key the TypeScript side adds to the
   * query (`fixtureUrl()` in `harness.ts`). The plain `fixtureUrl()` of this module leaves them out.
   */
  licensePreset?: string;
  /** The selector of the grid container the scan includes; `[data-testid="grid"]` when absent. */
  root?: string;
  /** The cell a menu or an editor opens on; `[1, 1]` when absent. */
  cell?: [number, number];
  /** What the spec does before it scans. */
  state: A11yState;
  /** A device to emulate from the first load (Playwright's `devices` name), for a phone-only surface. */
  device?: string;
  /** What the page covers, for the reader of the baseline and the summary. */
  surface: string;
}

export const A11Y_PAGES: readonly A11yPage[];
export function fixtureUrl(page: Pick<A11yPage, 'fixture' | 'query'>, theme: string): string;
export function stateSteps(page: Pick<A11yPage, 'state' | 'cell' | 'device'>): string | undefined;
