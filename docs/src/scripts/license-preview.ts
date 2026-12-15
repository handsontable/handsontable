/**
 * Live license notices for the license key guide.
 *
 * On `*.handsontable.com`, core treats every license key as valid (`_ignored()` in
 * `handsontable/src/helpers/mixed.ts`), so a regular docs example never shows the license lock or
 * a license bar. This script renders them anyway, with core's own functions, so the guide shows the
 * real notices of the installed version instead of screenshots.
 *
 * A page opts in with an empty element:
 *
 *   <div class="hot-license-preview" data-state="missing"></div>
 *
 * States: `missing`, `invalid` (the blocking lock), `missing-feature` (the bar below the grid and
 * its console message), `powered-by` (the "Powered by Handsontable DataGrid" bar).
 *
 * The imports below are internal core modules, not public API. They live here, outside the guide's
 * examples, so they never reach a code tab, Copy Markdown, or `llms-full.txt`.
 * `src/scripts/__tests__/license-preview.test.mjs` fails when one of them changes shape.
 */
import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';
import { LOCK_CONTENT } from 'handsontable/utils/licenseBranding/content';
import { mountLicenseLock } from 'handsontable/utils/licenseBranding/lockScreen';
import { mountPoweredByBar } from 'handsontable/utils/licenseBranding/poweredByBar';
import {
  LICENSE_INFO_CLASS,
  mountBottomLicenseBar,
} from 'handsontable/utils/licenseNotification';
import {
  _buildMissingFeaturesMessage,
  _createLicenseBar,
  _createLicenseBarBlock,
} from 'handsontable/helpers/mixed';

registerAllModules();

type PreviewState = 'missing' | 'invalid' | 'missing-feature' | 'powered-by';

const STATES: PreviewState[] = ['missing', 'invalid', 'missing-feature', 'powered-by'];

// Names each preview, so a screen reader says which state the grid and its notice show.
const PREVIEW_LABELS: Record<PreviewState, string> = {
  missing: 'Preview: missing license key',
  invalid: 'Preview: invalid license key',
  'missing-feature': 'Preview: feature not included in the license key',
  'powered-by': 'Preview: Powered by Handsontable DataGrid bar',
};

// The feature the missing-feature preview names: a real plugin and its real license token.
const SAMPLE_MISSING_FEATURES = [{ name: 'Filters', capability: 'feat:filters' }];

const SAMPLE_DATA = [
  ['SKU-4821', 'Stainless Steel Water Bottle', 'Harbor Goods', 142],
  ['SKU-0093', 'Wireless Mouse', 'Alpine Supply Co.', 0],
  ['SKU-1177', 'Desk Lamp', 'Harbor Goods', 67],
  ['SKU-3402', 'Notebook, A5', 'Alpine Supply Co.', 310],
];

/**
 * Prints a console error into the preview, styled like the browser console. The label names the
 * level, so the red border is not the only cue.
 *
 * @param {HTMLElement} preview The preview element.
 * @param {string} text The message, as core builds it.
 */
function renderConsoleError(preview: HTMLElement, text: string): void {
  const box = document.createElement('div');
  const label = document.createElement('p');
  const line = document.createElement('p');

  // The same box the guide uses for the console messages it lists as text.
  box.className = 'hot-license-message hot-license-message--console hot-license-message--error';
  label.className = 'hot-license-message__label';
  label.textContent = 'Console error';
  line.textContent = text;
  box.append(label, line);
  preview.appendChild(box);
}

/**
 * Attaches the license notice of one state to a grid during its `init` hook. Core runs that hook
 * after its own license setup and before `afterInit`, the same moment it mounts a real notice, so the
 * notice gets the same width sync, `inert`, and announcement.
 *
 * @param {Handsontable} hot The grid.
 * @param {PreviewState} state The state to show.
 */
function mountNotice(hot: Handsontable, state: PreviewState): void {
  switch (state) {
    case 'missing':
    case 'invalid':
      mountLicenseLock(hot as any, LOCK_CONTENT[state]!({} as any));
      break;

    case 'missing-feature': {
      const { parts } = _buildMissingFeaturesMessage(SAMPLE_MISSING_FEATURES);
      const ownerDocument = hot.rootDocument;
      const bar = _createLicenseBar(ownerDocument, LICENSE_INFO_CLASS);

      // No `MISSING_FEATURES_CLASS` on the block: core removes a block carrying it once the grid's
      // own key turns out to cover every feature, which on this site it always does.
      bar.appendChild(_createLicenseBarBlock(ownerDocument, LICENSE_INFO_CLASS, parts));
      mountBottomLicenseBar(hot as any, bar);
      break;
    }

    case 'powered-by':
      mountPoweredByBar(hot as any);
      break;

    default:
      break;
  }
}

/**
 * Builds one preview: a small grid with the notice attached, plus the console message where core
 * exposes it.
 *
 * @param {HTMLElement} preview The `.hot-license-preview` element.
 */
function renderPreview(preview: HTMLElement): void {
  const state = preview.dataset.state as PreviewState;

  if (!STATES.includes(state) || preview.dataset.rendered === 'true') {
    return;
  }

  preview.dataset.rendered = 'true';
  // Keeps Starlight's prose styles (table margins and borders) off the grid, as the examples' wrapper does.
  preview.classList.add('not-content');
  preview.setAttribute('role', 'group');
  preview.setAttribute('aria-label', PREVIEW_LABELS[state]);

  const container = document.createElement('div');

  preview.appendChild(container);

  // eslint-disable-next-line no-new
  new Handsontable(container, {
    // A copy per grid: `minRows` appends rows to the source array, which the other previews would see.
    data: SAMPLE_DATA.map(row => [...row]),
    colHeaders: ['SKU', 'Product', 'Supplier', 'In stock'],
    rowHeaders: true,
    width: '100%',
    stretchH: 'all',
    height: 'auto',
    // The lock covers the table area only, so it needs more rows than four to fit its message and
    // button. The rows under it are hidden anyway.
    minRows: state === 'missing' || state === 'invalid' ? 8 : 0,
    // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
    init() {
      mountNotice(this, state);
    },
  });

  if (state === 'missing' || state === 'invalid') {
    // The lock titles itself with an `h2`, which would sit under this section's `h3` in the page
    // outline. The preview is part of that section, so its title is a level below it.
    preview.querySelector('.ht-dialog__title')?.setAttribute('aria-level', '4');
  }

  if (state === 'missing-feature') {
    // Core prints this message with `error()` (`utils/licenseNotification.ts`).
    renderConsoleError(preview, _buildMissingFeaturesMessage(SAMPLE_MISSING_FEATURES).text);
  }
}

/**
 * Scrolls the heading the URL names back into view. The browser scrolls to it before the previews
 * render, and the grids above it then push it down the page.
 */
function restoreHashTarget(): void {
  let id = '';

  try {
    id = decodeURIComponent(window.location.hash.slice(1));
  } catch {
    // A malformed escape in the URL names no heading.
    return;
  }

  const target = id ? document.getElementById(id) : null;

  if (target) {
    requestAnimationFrame(() => target.scrollIntoView());
  }
}

document.querySelectorAll<HTMLElement>('.hot-license-preview').forEach(renderPreview);
restoreHashTarget();
