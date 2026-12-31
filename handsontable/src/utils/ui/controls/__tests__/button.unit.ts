import { createTestContext } from '../../__tests__/testContext';
import { isButtonType, resolveButtonType } from '../../../../helpers/uiButton';
import { BUTTON_ICON_CLASS, createButton } from '../button';

describe('createButton', () => {
  describe('text mode', () => {
    it('builds a native button whose text is its name, with no aria-label', async() => {
      const { element, control } = createButton({ ...createTestContext(), label: 'Cancel' });

      expect(element).toBe(control);
      expect(element.tagName).toBe('BUTTON');
      expect(element.type).toBe('button');
      expect(element.textContent).toBe('Cancel');
      expect(element.hasAttribute('aria-label')).toBe(false);
      expect(element.hasAttribute('role')).toBe(false);
      expect(element.querySelector('i')).toBe(null);
    });

    it('uses the secondary variant by default and for an unknown value', async() => {
      const context = createTestContext();

      expect(createButton({ ...context, label: 'A' }).element.className).toBe('ht-button ht-button--secondary');
      expect(createButton({ ...context, label: 'A', variant: 'primary' }).element.className)
        .toBe('ht-button ht-button--primary');
      expect(createButton({ ...context, label: 'A', variant: 'x y" onclick=' as never }).element.className)
        .toBe('ht-button ht-button--secondary');
    });

    it('appends the extra class names', async() => {
      expect(createButton({ ...createTestContext(), label: 'A', className: 'legacy' })
        .element.classList.contains('legacy')).toBe(true);
    });

    it('replaces the text through setLabel()', async() => {
      const button = createButton({ ...createTestContext(), label: 'Cancel' });

      button.setLabel('Close');

      expect(button.element.textContent).toBe('Close');
    });

    it('moves the focus to the button through focus()', async() => {
      const button = createButton({ ...createTestContext(), label: 'Cancel' });

      document.body.appendChild(button.element);
      button.focus();

      expect(document.activeElement).toBe(button.element);

      button.element.remove();
    });
  });

  describe('icon and text mode', () => {
    it('puts a hidden icon before the label by default', async() => {
      const { element } = createButton({ ...createTestContext(), label: 'Export', icon: 'search' });
      const [icon, label] = Array.from(element.children);

      expect(icon.tagName).toBe('I');
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.classList.contains('ht-button__icon')).toBe(true);
      expect(label.className).toBe('ht-button__label');
      expect(label.textContent).toBe('Export');
      expect(element.hasAttribute('aria-label')).toBe(false);
    });

    it('puts the icon after the label for the end position', async() => {
      const { element } = createButton({
        ...createTestContext(), label: 'Export', icon: 'search', iconPosition: 'end',
      });

      expect(element.firstElementChild!.className).toBe('ht-button__label');
      expect(element.lastElementChild!.tagName).toBe('I');
    });

    it('removes the icon and keeps the label for setIcon(null)', async() => {
      const button = createButton({ ...createTestContext(), label: 'Export', icon: 'search' });

      button.setIcon(null);

      expect(button.element.querySelector('i')).toBe(null);
      expect(button.element.textContent).toBe('Export');
    });

    it('mirrors the icon in RTL with flipInRtl, also after setIcon()', async() => {
      const button = createButton({ ...createTestContext(), label: 'Next', icon: 'arrowRight', flipInRtl: true });

      expect(button.element.querySelector('i')!.classList.contains('ht-icon--flip-rtl')).toBe(true);

      button.setIcon('arrowLeft');

      expect(button.element.querySelector('i')!.classList.contains('ht-icon--flip-rtl')).toBe(true);
      expect(createButton({ ...createTestContext(), label: 'Next', icon: 'arrowRight' })
        .element.querySelector('i')!.classList.contains('ht-icon--flip-rtl')).toBe(false);
    });

    it('gives a text button an icon and keeps its text', async() => {
      const button = createButton({ ...createTestContext(), label: 'Export' });

      button.setIcon('search');
      button.setLabel('Find');

      expect(button.element.querySelectorAll('i').length).toBe(1);
      expect(button.element.querySelector('.ht-button__label')!.textContent).toBe('Find');
    });
  });

  describe('icon-only mode', () => {
    it('writes the label as aria-label and renders no text', async() => {
      const { element } = createButton({
        ...createTestContext(), label: 'Next page', icon: 'search', iconOnly: true,
      });

      expect(element.getAttribute('aria-label')).toBe('Next page');
      expect(element.textContent).toBe('');
      expect(element.children.length).toBe(1);
      expect(element.classList.contains('ht-button--icon-only')).toBe(true);
    });

    it('keeps the aria-label with ariaTags off, because it is the name', async() => {
      const { element } = createButton({
        ...createTestContext({ ariaTags: false }), label: 'Next page', icon: 'search', iconOnly: true,
      });

      expect(element.getAttribute('aria-label')).toBe('Next page');
    });

    it('updates the aria-label through setLabel() and never loses its icon', async() => {
      const button = createButton({
        ...createTestContext(), label: 'Next page', icon: 'search', iconOnly: true,
      });

      button.setLabel('Last page');
      button.setIcon(null);

      expect(button.element.getAttribute('aria-label')).toBe('Last page');
      expect(button.element.querySelectorAll('i').length).toBe(1);
    });

    it('keeps no label element when the icon is replaced', async() => {
      const button = createButton({ ...createTestContext(), label: 'Next page', icon: 'search', iconOnly: true });

      button.setIcon('arrowRight');

      expect(button.element.querySelectorAll('i').length).toBe(1);
      expect(button.element.querySelector('.ht-button__label')).toBe(null);
      expect(button.element.getAttribute('aria-label')).toBe('Next page');
    });

    it('falls back to a text button when no icon is given', async() => {
      const { element } = createButton({ ...createTestContext(), label: 'Next page', iconOnly: true });

      expect(element.textContent).toBe('Next page');
      expect(element.hasAttribute('aria-label')).toBe(false);
    });
  });

  describe('ghost variant', () => {
    it('adds the ghost modifier, alone and with the icon-only shape', async() => {
      const context = createTestContext();

      expect(createButton({ ...context, label: 'A', variant: 'ghost' }).element.className)
        .toBe('ht-button ht-button--ghost');
      expect(createButton({ ...context, label: 'Close', variant: 'ghost', icon: 'chipClose', iconOnly: true })
        .element.className).toBe('ht-button ht-button--ghost ht-button--icon-only');
    });

    it('stays out of the button types a setting accepts', async() => {
      // The dialog, empty data state, and notification `type` settings test and resolve through these two,
      // so a ghost button cannot be configured where a bordered one is expected.
      expect(isButtonType('ghost')).toBe(false);
      expect(resolveButtonType('ghost')).toBe('secondary');
    });
  });

  describe('link variant', () => {
    it('adds the link modifier and writes no name of its own', async() => {
      const button = createButton({ ...createTestContext(), label: 'Select all', variant: 'link' });

      expect(button.element.className).toBe('ht-button ht-button--link');
      expect(button.element.tagName).toBe('BUTTON');
      expect(button.element.type).toBe('button');
      expect(button.element.textContent).toBe('Select all');
      expect(button.element.hasAttribute('aria-label')).toBe(false);
    });

    it('runs its callback on activation, and not while it is disabled', async() => {
      const button = createButton({ ...createTestContext(), label: 'Select all', variant: 'link' });
      const callback = jest.fn();

      button.onActivate(callback);
      button.element.click();
      button.setDisabled(true);
      button.element.click();

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('stays out of the button types a setting accepts', async() => {
      expect(isButtonType('link')).toBe(false);
      expect(resolveButtonType('link')).toBe('secondary');
    });
  });

  describe('icon class name', () => {
    it('adds the extra class to the icon, and keeps it on an icon set later', async() => {
      const button = createButton({
        ...createTestContext(), label: 'Close', icon: 'chipClose', iconOnly: true, iconClassName: 'surface-icon',
      });
      const icon = button.element.querySelector('i');

      expect(icon?.classList.contains(BUTTON_ICON_CLASS)).toBe(true);
      expect(icon?.classList.contains('surface-icon')).toBe(true);

      button.setIcon('search');

      const replaced = button.element.querySelector('i');

      expect(replaced).not.toBe(icon);
      expect(replaced?.classList.contains(BUTTON_ICON_CLASS)).toBe(true);
      expect(replaced?.classList.contains('surface-icon')).toBe(true);
    });
  });

  describe('disabled state', () => {
    it('uses the native attribute by default', async() => {
      const button = createButton({ ...createTestContext(), label: 'A', disabled: true });

      expect(button.element.disabled).toBe(true);
      expect(button.element.hasAttribute('aria-disabled')).toBe(false);

      button.setDisabled(false);

      expect(button.element.disabled).toBe(false);
    });

    it('keeps the Tab stop and mirrors the state in aria-disabled with keepFocusable', async() => {
      const button = createButton({ ...createTestContext(), label: 'A', disabled: true, keepFocusable: true });

      expect(button.element.disabled).toBe(false);
      expect(button.element.hasAttribute('data-ht-disabled')).toBe(true);
      expect(button.element.getAttribute('aria-disabled')).toBe('true');

      button.setDisabled(false);

      expect(button.element.hasAttribute('data-ht-disabled')).toBe(false);
      expect(button.element.hasAttribute('aria-disabled')).toBe(false);
    });

    it('keeps the state in data-ht-disabled only, with ariaTags off', async() => {
      const button = createButton({
        ...createTestContext({ ariaTags: false }), label: 'A', disabled: true, keepFocusable: true,
      });

      expect(button.element.hasAttribute('data-ht-disabled')).toBe(true);
      expect(button.element.hasAttribute('aria-disabled')).toBe(false);
    });
  });

  describe('expanded and pressed states', () => {
    it('writes and removes aria-expanded and aria-pressed', async() => {
      const button = createButton({ ...createTestContext(), label: 'A' });

      button.setExpanded(false);
      button.setPressed(true);

      expect(button.element.getAttribute('aria-expanded')).toBe('false');
      expect(button.element.getAttribute('aria-pressed')).toBe('true');

      button.setExpanded(null);
      button.setPressed(null);

      expect(button.element.hasAttribute('aria-expanded')).toBe(false);
      expect(button.element.hasAttribute('aria-pressed')).toBe(false);
    });

    it('writes neither state with ariaTags off', async() => {
      const button = createButton({ ...createTestContext({ ariaTags: false }), label: 'A' });

      button.setExpanded(true);
      button.setPressed(true);

      expect(button.element.hasAttribute('aria-expanded')).toBe(false);
      expect(button.element.hasAttribute('aria-pressed')).toBe(false);
    });
  });

  describe('onActivate()', () => {
    it('runs the callback on a click', async() => {
      const button = createButton({ ...createTestContext(), label: 'A' });
      const callback = jest.fn();

      button.onActivate(callback);
      button.element.click();

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('runs the callback with the button as `this` and the click as its argument', async() => {
      const button = createButton({ ...createTestContext(), label: 'A' });
      const seen: { self: unknown; event: Event | null; currentTarget: EventTarget | null } = {
        self: null, event: null, currentTarget: null,
      };

      // A surface hands a customer's callback on, and a listener added straight to a button has
      // always run with the button as `this`.
      button.onActivate(function(this: HTMLButtonElement, event: Event) {
        seen.self = this;
        seen.event = event;
        // Read here: `currentTarget` is `null` again once the dispatch is over.
        seen.currentTarget = event.currentTarget;
      });
      button.element.click();

      expect(seen.self).toBe(button.element);
      expect(seen.event?.type).toBe('click');
      expect(seen.currentTarget).toBe(button.element);
    });

    it('does not run the callback while a focusable button is disabled, with ARIA on or off', async() => {
      [true, false].forEach((ariaTags) => {
        const button = createButton({
          ...createTestContext({ ariaTags }), label: 'A', disabled: true, keepFocusable: true,
        });
        const callback = jest.fn();

        button.onActivate(callback);
        button.element.click();

        expect(callback).not.toHaveBeenCalled();

        button.setDisabled(false);
        button.element.click();

        expect(callback).toHaveBeenCalledTimes(1);
      });
    });

    it('does not run the callback while the button is natively disabled', async() => {
      const button = createButton({ ...createTestContext(), label: 'A', disabled: true });
      const callback = jest.fn();

      button.onActivate(callback);
      // `.click()` is blocked by the browser on a disabled button, so dispatch the event itself.
      button.element.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(callback).not.toHaveBeenCalled();

      button.setDisabled(false);
      button.element.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('stops running the callback once the context event manager is cleared', async() => {
      const context = createTestContext();
      const button = createButton({ ...context, label: 'A' });
      const callback = jest.fn();

      button.onActivate(callback);
      context.eventManager.clear();
      button.element.click();

      expect(callback).not.toHaveBeenCalled();
    });
  });
});
