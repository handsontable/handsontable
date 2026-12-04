import { confirmTemplate } from '../confirm';
import { DialogUI } from '../../ui';
import EventManager from '../../../../eventManager';

/**
 * Renders a confirm dialog the way the plugin does: the template builds the content and `DialogUI`
 * builds the buttons with the shared button control. Returns the rendered dialog element.
 *
 * @param {object} vars The template variables.
 * @returns {HTMLElement}
 */
function render(vars) {
  const ui = new DialogUI({
    overlayContainer: document.createElement('div'),
    isRtl: false,
    sanitizer: content => content,
    warnScope: document.createElement('div'),
    uiContext: { rootDocument: document, eventManager: new EventManager({}), ariaTags: true },
  });

  ui.useTemplate('confirm', vars);
  ui.updateDialog({
    isVisible: true,
    customClassName: '',
    background: '',
    contentBackground: false,
    animation: false,
    a11y: {},
  });

  return ui.getContainer();
}

describe('confirm dialog (template and DialogUI buttons)', () => {
  describe('button type', () => {
    it('should render the supported types as they are', () => {
      const fragment = render({
        title: 'Title',
        buttons: [
          { text: 'Ok', type: 'primary' },
          { text: 'Cancel', type: 'secondary' },
        ],
      });
      const buttons = fragment.querySelectorAll('button');

      expect(Array.from(buttons[0].classList)).toEqual(['ht-button', 'ht-button--primary']);
      expect(Array.from(buttons[1].classList)).toEqual(['ht-button', 'ht-button--secondary']);
    });

    it.each([
      ['an attribute break', 'primary" onclick="window.pwned = true'],
      ['an element break', '"><img src="x" onerror="window.pwned = true">'],
      ['a space', 'a b'],
      ['a tag', '<img>'],
      ['a non-string', 123],
      ['an unsupported name', 'tertiary'],
    ])('should fall back to `secondary` when the type contains %s', (_, type) => {
      const fragment = render({
        title: 'Title',
        buttons: [{ text: 'Ok', type }],
      });
      const button = fragment.querySelector('button');

      expect(Array.from(button.classList)).toEqual(['ht-button', 'ht-button--secondary']);
      // the exact attribute set is the point: an escaped payload shows up here as an extra
      // attribute. If a legitimate change adds one, update the expected list rather than
      // loosening the assertion.
      expect(button.getAttributeNames().sort()).toEqual(['class', 'type']);
      expect(button.getAttribute('type')).toBe('button');
      expect(fragment.querySelectorAll('img').length).toBe(0);
      expect(fragment.querySelectorAll('button').length).toBe(1);
    });
  });

  describe('element ids', () => {
    it('should render the title and description ids derived from the passed id', () => {
      const template = confirmTemplate({
        id: 'ht_id',
        title: 'Title',
        description: 'Description',
      });
      const fragment = template.compile(document).fragment;
      const title = fragment.querySelector('h2');
      const description = fragment.querySelector('p');

      // sorted, because the attribute order follows the order `buildTemplate` writes them in
      // (`class` before `attrs`) and carries no meaning. The set is what matters: an escaped
      // payload would show up here as an extra attribute.
      expect(title.getAttributeNames().sort()).toEqual(['class', 'id']);
      expect(title.id).toBe('ht_id-dialog-confirm-title');
      expect(description.id).toBe('ht_id-dialog-confirm-description');
    });

    it('should keep the a11y references in sync with the rendered ids', () => {
      const template = confirmTemplate({
        id: 'ht_id',
        title: 'Title',
        description: 'Description',
      });
      const fragment = template.compile(document).fragment;
      const a11yOptions = template.dialogA11YOptions();

      expect(a11yOptions.ariaLabelledby).toBe(fragment.querySelector('h2').id);
      expect(a11yOptions.ariaDescribedby).toBe(fragment.querySelector('p').id);
    });
  });

  describe('text content', () => {
    it('should strip tags from the title, description and button text', () => {
      const fragment = render({
        title: 'Title<img src="x">',
        description: 'Description<img src="x">',
        buttons: [{ text: 'Ok<img src="x">', type: 'primary' }],
      });

      expect(fragment.querySelector('h2').textContent).toBe('Title');
      expect(fragment.querySelector('p').textContent).toBe('Description');
      expect(fragment.querySelector('button').textContent).toBe('Ok');
      expect(fragment.querySelectorAll('img').length).toBe(0);
    });
  });
});
