import { DialogUI } from '../ui';
import { DIALOG_CLASS_NAME } from '../constants';
import EventManager from '../../../eventManager';

describe('DialogUI', () => {
  /**
   * Builds a UI instance the way the plugin does.
   *
   * @param {HTMLElement|null} overlayContainer The overlays element to install into.
   * @param {EventManager} [eventManager] The event manager the buttons' listeners are counted on.
   * @returns {DialogUI} The UI instance.
   */
  function buildUI(overlayContainer, eventManager = new EventManager({})) {
    return new DialogUI({
      overlayContainer,
      isRtl: false,
      sanitizer: content => content,
      warnScope: document.createElement('div'),
      uiContext: { rootDocument: document, eventManager, ariaTags: true },
    });
  }

  describe('without an overlay container', () => {
    // `rootOverlaysElement` is created only for a root instance, so a nested grid - what the
    // `handsontable` cell type creates - passes `null` here. The dialog must stay silent there, not
    // throw: reading `ownerDocument` off the missing container took the whole grid down.
    it('should install without throwing', () => {
      expect(() => buildUI(null)).not.toThrow();
    });

    it('should build the container in the warn scope\'s document', () => {
      const ui = buildUI(null);
      const container = ui.getContainer();

      expect(container.ownerDocument).toBe(document);
      expect(container.classList.contains(DIALOG_CLASS_NAME)).toBe(true);
    });

    it('should append nothing, so the dialog never shows on a nested grid', () => {
      const ui = buildUI(null);
      const container = ui.getContainer();

      // it stays in the fragment it was built in, never reaching a live tree
      expect(container.parentNode.nodeType).toBe(Node.DOCUMENT_FRAGMENT_NODE);
      expect(document.body.contains(container)).toBe(false);
    });

    it('should update the dialog without throwing', () => {
      const ui = buildUI(null);

      ui.useDefaultTemplate();

      expect(() => ui.updateDialog({
        isVisible: true,
        content: 'Nested',
        customClassName: '',
        background: '',
        contentBackground: false,
        animation: false,
        a11y: {},
      })).not.toThrow();
    });
  });

  describe('with an overlay container', () => {
    it('should install into the container it was given', () => {
      const overlayContainer = document.createElement('div');
      const ui = buildUI(overlayContainer);

      expect(ui.getContainer().parentNode).toBe(overlayContainer);
    });
  });

  describe('after the dialog is destroyed', () => {
    /**
     * Collects the errors thrown by event listeners while `callback` runs.
     *
     * @param {Function} callback The code to run.
     * @returns {Error[]} The errors the listeners threw.
     */
    function collectListenerErrors(callback) {
      const errors = [];
      const onError = (event) => {
        errors.push(event.error);
        event.preventDefault();
      };

      window.addEventListener('error', onError);

      try {
        callback();
      } finally {
        window.removeEventListener('error', onError);
      }

      return errors;
    }

    it('should ignore a late `transitionend` event', () => {
      const overlayContainer = document.createElement('div');
      const ui = buildUI(overlayContainer);
      const container = ui.getContainer();

      document.body.appendChild(overlayContainer);
      ui.destroyDialog();

      const errors = collectListenerErrors(() => {
        container.dispatchEvent(new Event('transitionend'));
      });

      overlayContainer.remove();

      expect(errors).toEqual([]);
    });
  });

  describe('hiding with the animation', () => {
    const SHOW_CLASS_NAME = `${DIALOG_CLASS_NAME}--show`;
    const OPACITY_FADE = { transitionProperty: 'opacity' };
    const TRANSFORM_TRANSITION = { transitionProperty: 'transform' };
    const KEYFRAME_ANIMATION = { animationName: 'pulse' };

    /**
     * Builds a UI attached to the document, with a child inside its container that transition events
     * can bubble up from, and the container's `getAnimations()` answering the given list.
     *
     * @param {object[]} animations The list `getAnimations()` returns until the test replaces it.
     * @returns {{ ui: DialogUI, container: HTMLElement, child: HTMLElement, overlayContainer: HTMLElement,
     * setAnimations: Function }}
     */
    function buildAnimatedUI(animations) {
      const overlayContainer = document.createElement('div');
      const ui = buildUI(overlayContainer);
      const container = ui.getContainer();
      const child = document.createElement('span');
      let running = animations;

      container.appendChild(child);
      container.getAnimations = () => running;
      document.body.appendChild(overlayContainer);

      return {
        ui,
        container,
        child,
        overlayContainer,
        setAnimations(list) {
          running = list;
        },
      };
    }

    it('should hide at once when a bubbling `transitionstart` came before the hide but no transition runs', () => {
      const { ui, container, child, overlayContainer } = buildAnimatedUI([]);

      ui.showDialog(true);
      child.dispatchEvent(new Event('transitionstart', { bubbles: true }));
      ui.hideDialog(true);

      expect(container.classList.contains(SHOW_CLASS_NAME)).toBe(false);
      expect(container.style.display).toBe('none');

      overlayContainer.remove();
    });

    it('should wait for the end of its own fade-out and ignore a `transitionend` from the content', () => {
      const { ui, container, child, overlayContainer, setAnimations } = buildAnimatedUI([OPACITY_FADE]);

      ui.showDialog(true);
      container.dispatchEvent(new Event('transitionstart'));
      ui.hideDialog(true);

      expect(container.style.display).toBe('block');

      child.dispatchEvent(new Event('transitionend', { bubbles: true }));

      expect(container.style.display).toBe('block');

      setAnimations([]);
      container.dispatchEvent(new Event('transitionend'));

      expect(container.style.display).toBe('none');

      overlayContainer.remove();
    });

    it('should hide when its fade-out is canceled', () => {
      const { ui, container, child, overlayContainer, setAnimations } = buildAnimatedUI([OPACITY_FADE]);

      ui.showDialog(true);
      container.dispatchEvent(new Event('transitionstart'));
      ui.hideDialog(true);
      child.dispatchEvent(new Event('transitioncancel', { bubbles: true }));

      expect(container.style.display).toBe('block');

      setAnimations([]);
      container.dispatchEvent(new Event('transitioncancel'));

      expect(container.style.display).toBe('none');

      overlayContainer.remove();
    });

    it('should hide at once when only a keyframe animation runs on the dialog', () => {
      const { ui, container, overlayContainer } = buildAnimatedUI([KEYFRAME_ANIMATION]);

      ui.showDialog(true);
      ui.hideDialog(true);

      expect(container.style.display).toBe('none');

      overlayContainer.remove();
    });

    it('should hide at the end of the fade-out while a keyframe animation still runs', () => {
      const { ui, container, overlayContainer, setAnimations } = buildAnimatedUI([OPACITY_FADE, KEYFRAME_ANIMATION]);

      ui.showDialog(true);
      ui.hideDialog(true);

      expect(container.style.display).toBe('block');

      setAnimations([KEYFRAME_ANIMATION]);
      container.dispatchEvent(new Event('transitionend'));

      expect(container.style.display).toBe('none');

      overlayContainer.remove();
    });

    it('should wait for the end of a custom transition on a property other than opacity', () => {
      const { ui, container, overlayContainer, setAnimations } = buildAnimatedUI([TRANSFORM_TRANSITION]);

      ui.showDialog(true);
      ui.hideDialog(true);

      expect(container.style.display).toBe('block');

      setAnimations([]);
      container.dispatchEvent(new Event('transitionend'));

      expect(container.style.display).toBe('none');

      overlayContainer.remove();
    });

    it('should stay shown on a `transitionend` while the dialog is shown', () => {
      const { ui, container, overlayContainer } = buildAnimatedUI([]);

      ui.showDialog(true);
      container.dispatchEvent(new Event('transitionend'));

      expect(container.classList.contains(SHOW_CLASS_NAME)).toBe(true);
      expect(container.style.display).toBe('block');

      overlayContainer.remove();
    });

    it('should hide at once in an engine without `getAnimations()`', () => {
      const overlayContainer = document.createElement('div');
      const ui = buildUI(overlayContainer);
      const container = ui.getContainer();

      document.body.appendChild(overlayContainer);
      container.getAnimations = undefined;

      ui.showDialog(true);
      ui.hideDialog(true);

      expect(container.style.display).toBe('none');

      overlayContainer.remove();
    });
  });

  describe('confirm template buttons', () => {
    const DIALOG_STATE = {
      isVisible: true,
      customClassName: '',
      background: '',
      contentBackground: false,
      animation: false,
      a11y: {},
    };

    /**
     * Builds a UI with an event manager whose listeners the test can count, and shows a confirm
     * dialog with two buttons.
     *
     * @param {Function} onOk The callback of the OK button.
     * @returns {{ ui: DialogUI, owner: object, overlayContainer: HTMLElement }}
     */
    function showConfirm(onOk) {
      const owner = {};
      const overlayContainer = document.createElement('div');
      const ui = buildUI(overlayContainer, new EventManager(owner));

      document.body.appendChild(overlayContainer);
      ui.useTemplate('confirm', {
        id: 'grid',
        title: 'Title',
        description: 'Description',
        buttons: [
          { text: 'OK', type: 'primary', callback: onOk },
          { text: 'Cancel', type: 'not-a-type' },
        ],
      });
      ui.updateDialog(DIALOG_STATE);

      return { ui, owner, overlayContainer };
    }

    it('should render the buttons with the markup of the shared button control', () => {
      const { ui, overlayContainer } = showConfirm(() => {});
      const buttons = ui.getContainer().querySelectorAll(`.${DIALOG_CLASS_NAME}__buttons > *`);

      // Attribute order is not observable, so the markup is compared as a tag, a set of attributes, and a text.
      expect(Array.from(buttons, button => ({
        tag: button.tagName,
        attributes: Object.fromEntries(Array.from(button.attributes, ({ name, value }) => [name, value])),
        text: button.innerHTML,
      }))).toEqual([
        { tag: 'BUTTON', attributes: { type: 'button', class: 'ht-button ht-button--primary' }, text: 'OK' },
        { tag: 'BUTTON', attributes: { type: 'button', class: 'ht-button ht-button--secondary' }, text: 'Cancel' },
      ]);

      overlayContainer.remove();
    });

    it('should run the button callback once per click', () => {
      const onOk = jasmine.createSpy('onOk');
      const { ui, overlayContainer } = showConfirm(onOk);

      ui.getContainer().querySelector('.ht-button--primary').click();

      expect(onOk).toHaveBeenCalledTimes(1);

      overlayContainer.remove();
    });

    it('should run the button callback with the button as `this`', () => {
      let receiver = null;
      const { ui, overlayContainer } = showConfirm(function() {
        receiver = this;
      });
      const button = ui.getContainer().querySelector('.ht-button--primary');

      button.click();

      expect(receiver).toBe(button);

      overlayContainer.remove();
    });

    it('should keep working when a button\'s own callback re-renders the dialog', () => {
      const calls = [];
      let ui;

      function onOk() {
        calls.push(this.textContent);
        // The handle of this button is destroyed while its own listener is dispatching.
        ui.useTemplate('confirm', {
          id: 'grid',
          title: 'Second',
          buttons: [{ text: 'Again', type: 'primary', callback: onOk }],
        });
        ui.updateDialog(DIALOG_STATE);
      }

      const shown = showConfirm(onOk);
      const { owner, overlayContainer } = shown;

      ui = shown.ui;
      ui.getContainer().querySelector('.ht-button--primary').click();

      expect(calls).toEqual(['OK']);
      expect(owner.eventListeners.length).toBe(1);

      ui.getContainer().querySelector('.ht-button--primary').click();

      expect(calls).toEqual(['OK', 'Again']);
      expect(owner.eventListeners.length).toBe(1);

      overlayContainer.remove();
    });

    it('should add its listeners through the owner\'s event manager and drop them on a re-render and on destroy', () => {
      const { ui, owner, overlayContainer } = showConfirm(() => {});

      expect(owner.eventListeners.length).toBe(1);

      ui.updateDialog(DIALOG_STATE);

      expect(owner.eventListeners.length).toBe(1);

      ui.destroyDialog();

      expect(owner.eventListeners.length).toBe(0);

      overlayContainer.remove();
    });
  });
});
