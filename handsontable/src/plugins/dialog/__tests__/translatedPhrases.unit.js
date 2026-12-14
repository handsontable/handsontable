import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { Dialog } from '../dialog';
import plPL from '../../../i18n/languages/pl-PL';
import enUS from '../../../i18n/languages/en-US';
import * as C from '../../../i18n/constants';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * Returns the dialog container element of the grid.
 *
 * @param {Core} hot The grid instance.
 * @returns {HTMLElement}
 */
function getDialogElement(hot) {
  return hot.rootOverlaysElement.querySelector('.ht-dialog');
}

/**
 * Returns the text of the element that labels the dialog through `aria-labelledby`.
 *
 * @param {Core} hot The grid instance.
 * @returns {string}
 */
function getLabelledByText(hot) {
  const id = getDialogElement(hot).getAttribute('aria-labelledby');

  return hot.rootDocument.getElementById(id).textContent;
}

describe('Dialog built-in phrases', () => {
  let container;
  let hot;

  beforeAll(() => {
    registerPlugin(Dialog);
    Handsontable.languages.registerLanguageDictionary(plPL);
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Creates a grid with the Dialog plugin enabled.
   *
   * @param {object} settings Additional settings.
   * @returns {Core}
   */
  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      data: [['A1', 'B1'], ['A2', 'B2']],
      dialog: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  describe('the default accessible name of a content dialog', () => {
    it('is the English phrase on an en-US grid', () => {
      createGrid();

      hot.getPlugin('dialog').show({ content: 'Text' });

      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Dialog');
    });

    it('is translated to the grid language, while the setting keeps its default value', () => {
      createGrid({ language: 'pl-PL' });
      const dialog = hot.getPlugin('dialog');

      dialog.show({ content: 'Text' });

      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Okno dialogowe');
      expect(dialog.getSetting('a11y').ariaLabel).toBe('Dialog');
    });

    it('is translated when the default comes from the `dialog` setting object', () => {
      createGrid({ language: 'pl-PL', dialog: { a11y: { role: 'dialog', ariaLabel: 'Dialog' } } });

      hot.getPlugin('dialog').show({ content: 'Text' });

      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Okno dialogowe');
    });

    it('keeps a custom label as given', () => {
      createGrid({ language: 'pl-PL' });

      hot.getPlugin('dialog').show({ content: 'Text', a11y: { ariaLabel: 'Ustawienia eksportu' } });

      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Ustawienia eksportu');
    });

    it('sets no label for an empty one', () => {
      createGrid({ language: 'pl-PL' });

      hot.getPlugin('dialog').show({ content: 'Text', a11y: { ariaLabel: '' } });

      expect(getDialogElement(hot).hasAttribute('aria-label')).toBe(false);
    });

    it('follows a language change made while the dialog is visible, keeping the focus inside', () => {
      createGrid();
      const dialog = hot.getPlugin('dialog');
      const button = hot.rootDocument.createElement('button');

      button.textContent = 'Close';
      hot.selectCell(0, 0);
      dialog.show({ content: button });
      getDialogElement(hot).querySelector('button').focus();

      hot.updateSettings({ language: 'pl-PL' });

      expect(dialog.isVisible()).toBe(true);
      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Okno dialogowe');
      expect(hot.rootDocument.activeElement).toBe(getDialogElement(hot).querySelector('button'));

      hot.updateSettings({ language: 'en-US' });

      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Dialog');
    });

    it('keeps a custom label after a language change', () => {
      createGrid();

      hot.getPlugin('dialog').show({ content: 'Text', a11y: { ariaLabel: 'Export settings' } });
      hot.updateSettings({ language: 'pl-PL' });

      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Export settings');
    });

    it('adds no label to a dialog named by its title after a language change', () => {
      createGrid();

      hot.getPlugin('dialog').showAlert();
      hot.updateSettings({ language: 'pl-PL' });

      expect(getDialogElement(hot).hasAttribute('aria-label')).toBe(false);
      expect(getLabelledByText(hot)).toBe('Alert');
    });

    it('keeps a DocumentFragment content on screen after a language change', () => {
      createGrid();
      const fragment = hot.rootDocument.createDocumentFragment();
      const paragraph = hot.rootDocument.createElement('p');

      paragraph.textContent = 'Exporting rows';
      fragment.appendChild(paragraph);
      hot.getPlugin('dialog').show({ content: fragment });

      hot.updateSettings({ language: 'pl-PL' });

      expect(getDialogElement(hot).textContent).toContain('Exporting rows');
      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Okno dialogowe');
    });

    it('is translated for a dialog shown after a language change made while it was hidden', () => {
      createGrid();
      const dialog = hot.getPlugin('dialog');

      dialog.show({ content: 'Text' });
      dialog.hide();
      hot.updateSettings({ language: 'pl-PL' });
      dialog.show();

      expect(getDialogElement(hot).getAttribute('aria-label')).toBe('Okno dialogowe');
    });
  });

  describe('the default titles', () => {
    it('stay English when an en-US dictionary registered over the built-in one lacks them', () => {
      const partial = { ...enUS };

      delete partial[C.DIALOG_ALERT_TITLE];
      delete partial[C.DIALOG_CONFIRM_TITLE];
      Handsontable.languages.registerLanguageDictionary(partial);

      try {
        createGrid();
        const dialog = hot.getPlugin('dialog');

        dialog.showAlert();

        expect(getLabelledByText(hot)).toBe('Alert');

        dialog.hide();
        dialog.showConfirm();

        expect(getLabelledByText(hot)).toBe('Confirm');
      } finally {
        Handsontable.languages.registerLanguageDictionary(enUS);
      }
    });

    it('are the English phrases on an en-US grid', () => {
      createGrid();
      const dialog = hot.getPlugin('dialog');

      dialog.showAlert();

      expect(getLabelledByText(hot)).toBe('Alert');

      dialog.hide();
      dialog.showConfirm();

      expect(getLabelledByText(hot)).toBe('Confirm');
    });

    it('are translated to the grid language', () => {
      createGrid({ language: 'pl-PL' });
      const dialog = hot.getPlugin('dialog');

      dialog.showAlert({ description: 'Opis' });

      expect(getLabelledByText(hot)).toBe('Komunikat');

      dialog.hide();
      dialog.showConfirm({ description: 'Opis' });

      expect(getLabelledByText(hot)).toBe('Potwierdzenie');
    });

    it('give way to a title the caller passes', () => {
      createGrid({ language: 'pl-PL' });
      const dialog = hot.getPlugin('dialog');

      dialog.showAlert('Zapisano');

      expect(getLabelledByText(hot)).toBe('Zapisano');

      dialog.hide();
      dialog.showConfirm({ title: 'Usunąć wiersz?' });

      expect(getLabelledByText(hot)).toBe('Usunąć wiersz?');
    });
  });
});
