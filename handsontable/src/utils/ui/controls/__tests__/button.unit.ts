import EventManager from '../../../../eventManager';
import { createButton } from '../button';

const rootDocument = document;

describe('createButton', () => {
  describe('text mode', () => {
    it('builds a native button whose text is its name, with no aria-label', () => {
      const { element, control } = createButton({ rootDocument, label: 'Cancel' });

      expect(element).toBe(control);
      expect(element.tagName).toBe('BUTTON');
      expect(element.type).toBe('button');
      expect(element.textContent).toBe('Cancel');
      expect(element.hasAttribute('aria-label')).toBe(false);
      expect(element.hasAttribute('role')).toBe(false);
      expect(element.querySelector('i')).toBe(null);
    });

    it('uses the secondary variant by default and for an unknown value', () => {
      expect(createButton({ rootDocument, label: 'A' }).element.className).toBe('ht-button ht-button--secondary');
      expect(createButton({ rootDocument, label: 'A', variant: 'primary' }).element.className)
        .toBe('ht-button ht-button--primary');
      expect(createButton({ rootDocument, label: 'A', variant: 'x y" onclick=' as never }).element.className)
        .toBe('ht-button ht-button--secondary');
    });

    it('appends the extra class names', () => {
      expect(createButton({ rootDocument, label: 'A', className: 'legacy' }).element.classList.contains('legacy'))
        .toBe(true);
    });

    it('replaces the text through setLabel()', () => {
      const button = createButton({ rootDocument, label: 'Cancel' });

      button.setLabel('Close');

      expect(button.element.textContent).toBe('Close');
    });
  });

  describe('icon and text mode', () => {
    it('puts a hidden icon before the label by default', () => {
      const { element } = createButton({ rootDocument, label: 'Export', icon: 'search' });
      const [icon, label] = Array.from(element.children);

      expect(icon.tagName).toBe('I');
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.classList.contains('ht-button__icon')).toBe(true);
      expect(label.className).toBe('ht-button__label');
      expect(label.textContent).toBe('Export');
      expect(element.hasAttribute('aria-label')).toBe(false);
    });

    it('puts the icon after the label for the end position', () => {
      const { element } = createButton({ rootDocument, label: 'Export', icon: 'search', iconPosition: 'end' });

      expect(element.firstElementChild!.className).toBe('ht-button__label');
      expect(element.lastElementChild!.tagName).toBe('I');
    });

    it('removes the icon and keeps the label for setIcon(null)', () => {
      const button = createButton({ rootDocument, label: 'Export', icon: 'search' });

      button.setIcon(null);

      expect(button.element.querySelector('i')).toBe(null);
      expect(button.element.textContent).toBe('Export');
    });

    it('gives a text button an icon and keeps its text', () => {
      const button = createButton({ rootDocument, label: 'Export' });

      button.setIcon('search');
      button.setLabel('Find');

      expect(button.element.querySelectorAll('i').length).toBe(1);
      expect(button.element.querySelector('.ht-button__label')!.textContent).toBe('Find');
    });
  });

  describe('icon-only mode', () => {
    it('writes the label as aria-label and renders no text', () => {
      const { element } = createButton({ rootDocument, label: 'Next page', icon: 'search', iconOnly: true });

      expect(element.getAttribute('aria-label')).toBe('Next page');
      expect(element.textContent).toBe('');
      expect(element.children.length).toBe(1);
      expect(element.classList.contains('ht-button--icon-only')).toBe(true);
    });

    it('updates the aria-label through setLabel() and never loses its icon', () => {
      const button = createButton({ rootDocument, label: 'Next page', icon: 'search', iconOnly: true });

      button.setLabel('Last page');
      button.setIcon(null);

      expect(button.element.getAttribute('aria-label')).toBe('Last page');
      expect(button.element.querySelectorAll('i').length).toBe(1);
    });

    it('falls back to a text button when no icon is given', () => {
      const { element } = createButton({ rootDocument, label: 'Next page', iconOnly: true });

      expect(element.textContent).toBe('Next page');
      expect(element.hasAttribute('aria-label')).toBe(false);
    });
  });

  describe('disabled state', () => {
    it('uses the native attribute by default', () => {
      const button = createButton({ rootDocument, label: 'A', disabled: true });

      expect(button.element.disabled).toBe(true);
      expect(button.element.hasAttribute('aria-disabled')).toBe(false);

      button.setDisabled(false);

      expect(button.element.disabled).toBe(false);
    });

    it('keeps the Tab stop and uses aria-disabled with keepFocusable', () => {
      const button = createButton({ rootDocument, label: 'A', disabled: true, keepFocusable: true });

      expect(button.element.disabled).toBe(false);
      expect(button.element.getAttribute('aria-disabled')).toBe('true');

      button.setDisabled(false);

      expect(button.element.hasAttribute('aria-disabled')).toBe(false);
    });
  });

  describe('expanded and pressed states', () => {
    it('writes and removes aria-expanded and aria-pressed', () => {
      const button = createButton({ rootDocument, label: 'A' });

      button.setExpanded(false);
      button.setPressed(true);

      expect(button.element.getAttribute('aria-expanded')).toBe('false');
      expect(button.element.getAttribute('aria-pressed')).toBe('true');

      button.setExpanded(null);
      button.setPressed(null);

      expect(button.element.hasAttribute('aria-expanded')).toBe(false);
      expect(button.element.hasAttribute('aria-pressed')).toBe(false);
    });
  });

  describe('onActivate()', () => {
    let eventManager: EventManager;

    beforeEach(() => {
      eventManager = new EventManager({});
    });

    afterEach(() => {
      eventManager.destroy();
    });

    it('runs the callback on a click', () => {
      const button = createButton({ rootDocument, label: 'A' });
      const callback = jest.fn();

      button.onActivate(eventManager, callback);
      button.element.click();

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('does not run the callback while the button is aria-disabled', () => {
      const button = createButton({ rootDocument, label: 'A', disabled: true, keepFocusable: true });
      const callback = jest.fn();

      button.onActivate(eventManager, callback);
      button.element.click();

      expect(callback).not.toHaveBeenCalled();

      button.setDisabled(false);
      button.element.click();

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('stops running the callback once the event manager is cleared', () => {
      const button = createButton({ rootDocument, label: 'A' });
      const callback = jest.fn();

      button.onActivate(eventManager, callback);
      eventManager.clear();
      button.element.click();

      expect(callback).not.toHaveBeenCalled();
    });
  });
});
