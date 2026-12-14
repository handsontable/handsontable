import { focusStopFrom, getTabStops, hasActionControl, resolveWrapTarget } from '../focusCycle';

describe('Dialog focusCycle', () => {
  let container: HTMLElement;

  /**
   * Builds a container with the given markup, attached to the document so `isVisible()` passes.
   *
   * @param {string} html Container content.
   * @returns {HTMLElement}
   */
  function build(html: string): HTMLElement {
    container = document.createElement('div');
    container.innerHTML = html;
    document.body.appendChild(container);

    return container;
  }

  /**
   * @param {string} id Element id.
   * @returns {HTMLElement}
   */
  function byId(id: string): HTMLElement {
    return container.querySelector(`#${id}`) as HTMLElement;
  }

  afterEach(() => {
    container?.remove();
  });

  describe('getTabStops()', () => {
    it('should return only the elements sequential focus visits, in document order', () => {
      build(`
        <input id="input1">
        <input id="input-hidden" type="hidden">
        <button id="button-disabled" disabled></button>
        <div id="minus" tabindex="-1"></div>
        <div id="catcher" class="htFocusCatcher" tabindex="0"></div>
        <button id="button1"></button>
        <div inert><button id="inert-button"></button></div>
      `);

      expect(getTabStops(container).map(el => el.id)).toEqual(['input1', 'button1']);
    });

    it('should leave out a control inside a disabled fieldset, but not one in its legend', () => {
      build(`
        <fieldset disabled><input id="in-fieldset"><legend><button id="in-legend"></button></legend></fieldset>
        <button id="button1"></button>
      `);

      expect(getTabStops(container).map(el => el.id)).toEqual(['in-legend', 'button1']);
    });

    it('should leave out an element hidden with visibility, also through an ancestor (jsdom fallback)', () => {
      build(`
        <button id="hidden-self" style="visibility: hidden"></button>
        <div style="visibility: hidden"><button id="hidden-parent"></button></div>
        <button id="button1"></button>
      `);

      expect(getTabStops(container).map(el => el.id)).toEqual(['button1']);
    });

    it('should ask checkVisibility() about the visibility property where the browser has it', () => {
      build('<button id="button1"></button><button id="button2"></button>');

      const checkVisibility = jest.fn((options?: { visibilityProperty?: boolean }) => (
        options?.visibilityProperty !== true
      ));

      byId('button1').checkVisibility = checkVisibility;

      expect(getTabStops(container).map(el => el.id)).toEqual(['button2']);
      expect(checkVisibility).toHaveBeenCalledWith({ visibilityProperty: true });
    });

    it('should put the elements with a positive tabindex first, in ascending order', () => {
      build(`
        <input id="plain1">
        <input id="second" tabindex="2">
        <input id="plain2">
        <input id="first" tabindex="1">
        <input id="also-second" tabindex="2">
      `);

      expect(getTabStops(container).map(el => el.id))
        .toEqual(['first', 'second', 'also-second', 'plain1', 'plain2']);
    });

    it('should place the stops of an open shadow root right after its host', () => {
      build(`
        <button id="before"></button>
        <div id="host"></div>
        <button id="after"></button>
      `);

      const shadowRoot = byId('host').attachShadow({ mode: 'open' });

      shadowRoot.innerHTML = '<input id="inner1"><span>text</span><input id="inner2">';

      expect(getTabStops(container).map(el => el.id)).toEqual(['before', 'inner1', 'inner2', 'after']);
    });

    it('should place the stops of a nested shadow root inside the outer one', () => {
      build('<div id="outer"></div><button id="last"></button>');

      const outerRoot = byId('outer').attachShadow({ mode: 'open' });

      outerRoot.innerHTML = '<input id="outer-input"><div id="inner"></div>';

      const innerRoot = (outerRoot.getElementById('inner') as HTMLElement).attachShadow({ mode: 'open' });

      innerRoot.innerHTML = '<input id="inner-input">';

      expect(getTabStops(container).map(el => el.id)).toEqual(['outer-input', 'inner-input', 'last']);
    });

    it('should count an editing host and a media element with controls although their tabIndex reads -1', () => {
      build(`
        <button id="save"></button>
        <div id="editor" contenteditable><b id="bold">text</b><span id="nested" contenteditable="true">x</span></div>
        <video id="video" controls></video>
        <audio id="audio" controls></audio>
        <div id="off" contenteditable="false"></div>
        <div id="minus" contenteditable tabindex="-1"></div>
      `);

      ['editor', 'nested', 'video', 'audio', 'off'].forEach((id) => {
        Object.defineProperty(byId(id), 'tabIndex', { value: -1, configurable: true });
      });

      expect(getTabStops(container).map(el => el.id)).toEqual(['save', 'editor', 'video', 'audio']);
    });

    it('should keep only the checked radio of a group', () => {
      build(`
        <button id="button"></button>
        <input type="radio" name="size" id="r1">
        <input type="radio" name="size" id="r2" checked>
        <input type="radio" name="size" id="r3">
      `);

      expect(getTabStops(container).map(el => el.id)).toEqual(['button', 'r2']);
      expect(getTabStops(container, true).map(el => el.id)).toEqual(['button', 'r2']);
    });

    it('should keep the first radio of a group with none checked for Tab and the last one for Shift+Tab', () => {
      build(`
        <input type="radio" name="size" id="r1">
        <input type="radio" name="size" id="r2">
        <input type="radio" name="size" id="r3">
        <button id="button"></button>
      `);

      expect(getTabStops(container).map(el => el.id)).toEqual(['r1', 'button']);
      expect(getTabStops(container, true).map(el => el.id)).toEqual(['r3', 'button']);
    });

    it('should tell radio groups apart by name and form, and keep a radio without a name', () => {
      build(`
        <form><input type="radio" name="size" id="form1-r1"><input type="radio" name="size" id="form1-r2"></form>
        <form><input type="radio" name="size" id="form2-r1" checked></form>
        <input type="radio" name="color" id="color-r1">
        <input type="radio" name="color" id="color-r2">
        <input type="radio" id="lonely1">
        <input type="radio" id="lonely2">
      `);

      expect(getTabStops(container).map(el => el.id))
        .toEqual(['form1-r1', 'form2-r1', 'color-r1', 'lonely1', 'lonely2']);
    });

    it('should count a scroll container with nothing focusable inside', () => {
      build(`
        <div id="scroller" style="overflow-y: auto"><p>long text</p></div>
        <div id="scroller-with-input" style="overflow-y: auto"><input id="input"></div>
        <div id="clipped" style="overflow-y: hidden"><p>long text</p></div>
      `);

      ['scroller', 'scroller-with-input', 'clipped'].forEach((id) => {
        Object.defineProperty(byId(id), 'scrollHeight', { value: 500, configurable: true });
        Object.defineProperty(byId(id), 'clientHeight', { value: 100, configurable: true });
      });

      expect(getTabStops(container).map(el => el.id)).toEqual(['scroller', 'input']);
    });

    it('should count a scroll container that holds only elements the Tab key skips', () => {
      build(`
        <div id="with-negative" style="overflow-y: auto"><span tabindex="-1">text</span></div>
        <div id="with-disabled" style="overflow-y: auto"><button disabled></button></div>
        <div id="with-inert" style="overflow-y: auto"><div inert><button></button></div></div>
        <div inert><div id="inert-scroller" style="overflow-y: auto"><p>long text</p></div></div>
      `);

      ['with-negative', 'with-disabled', 'with-inert', 'inert-scroller'].forEach((id) => {
        Object.defineProperty(byId(id), 'scrollHeight', { value: 500, configurable: true });
        Object.defineProperty(byId(id), 'clientHeight', { value: 100, configurable: true });
      });

      expect(getTabStops(container).map(el => el.id)).toEqual(['with-negative', 'with-disabled', 'with-inert']);
    });
  });

  describe('hasActionControl()', () => {
    it('should find a button among the stops', () => {
      build(`
        <input id="input">
        <a id="link" href="#x"></a>
        <select id="select"></select>
        <button id="button"></button>
        <input id="submit" type="submit">
        <div id="role-button" role="button" tabindex="0"></div>
      `);

      expect(hasActionControl([byId('input'), byId('link'), byId('select')])).toBe(false);
      expect(hasActionControl([byId('input'), byId('button')])).toBe(true);
      expect(hasActionControl([byId('submit')])).toBe(true);
      expect(hasActionControl([byId('role-button')])).toBe(true);
    });

    it('should leave out a button the caller calls actionless', () => {
      build('<button id="ok"></button><button id="cancel"></button>');

      expect(hasActionControl([byId('ok')], element => element.id === 'ok')).toBe(false);
      expect(hasActionControl([byId('ok'), byId('cancel')], element => element.id === 'ok')).toBe(true);
    });
  });

  describe('resolveWrapTarget()', () => {
    beforeEach(() => {
      build(`
        <p id="para">text</p>
        <button id="first"></button>
        <button id="middle"></button>
        <button id="last"></button>
      `);
    });

    it('should wrap from the last stop forwards to the first', () => {
      expect(resolveWrapTarget(container, byId('last'), false)?.id).toBe('first');
    });

    it('should wrap from the first stop backwards to the last', () => {
      expect(resolveWrapTarget(container, byId('first'), true)?.id).toBe('last');
    });

    it('should leave a middle stop to the browser', () => {
      expect(resolveWrapTarget(container, byId('middle'), false)).toBeNull();
      expect(resolveWrapTarget(container, byId('middle'), true)).toBeNull();
    });

    it('should pull focus back from the container itself or a non-stop inside it', () => {
      expect(resolveWrapTarget(container, container, false)?.id).toBe('first');
      expect(resolveWrapTarget(container, byId('para'), true)?.id).toBe('last');
    });

    it('should leave a focused non-stop with a stop ahead of it to the browser', () => {
      const between = document.createElement('h6');

      between.tabIndex = -1;
      byId('first').after(between);

      expect(resolveWrapTarget(container, between, false)).toBeNull();
      expect(resolveWrapTarget(container, between, true)).toBeNull();
    });

    it('should wrap from a focused non-stop with no stop ahead of it', () => {
      const after = document.createElement('div');

      after.tabIndex = -1;
      container.appendChild(after);

      expect(resolveWrapTarget(container, after, false)?.id).toBe('first');
      expect(resolveWrapTarget(container, after, true)).toBeNull();
      // The paragraph sits before every stop, so Tab is the browser's and Shift+Tab wraps.
      expect(resolveWrapTarget(container, byId('para'), false)).toBeNull();
    });

    it('should leave a focused ancestor of the stops to the browser on Tab and wrap it on Shift+Tab', () => {
      const wrapper = document.createElement('div');

      wrapper.tabIndex = -1;
      wrapper.append(...Array.from(container.children));
      container.appendChild(wrapper);

      expect(resolveWrapTarget(container, wrapper, false)).toBeNull();
      expect(resolveWrapTarget(container, wrapper, true)?.id).toBe('last');
    });

    it('should use the stops the caller passes', () => {
      expect(resolveWrapTarget(container, byId('middle'), false, [byId('first'), byId('middle')])?.id)
        .toBe('first');
    });

    it('should move every press from a stop to its neighbor when a stop has a positive tabindex', () => {
      byId('middle').tabIndex = 1;

      const stops = getTabStops(container);

      expect(stops.map(el => el.id)).toEqual(['middle', 'first', 'last']);
      expect(resolveWrapTarget(container, byId('middle'), false, stops)?.id).toBe('first');
      expect(resolveWrapTarget(container, byId('first'), false, stops)?.id).toBe('last');
      expect(resolveWrapTarget(container, byId('first'), true, stops)?.id).toBe('middle');
      expect(resolveWrapTarget(container, byId('last'), false, stops)?.id).toBe('middle');
    });

    it('should wrap from the last stop when it sits inside a shadow root', () => {
      const host = document.createElement('div');

      container.appendChild(host);
      host.attachShadow({ mode: 'open' }).innerHTML = '<input id="inner1"><input id="inner2">';

      const inner1 = host.shadowRoot!.getElementById('inner1')!;
      const inner2 = host.shadowRoot!.getElementById('inner2')!;

      expect(resolveWrapTarget(container, inner2, false)?.id).toBe('first');
      expect(resolveWrapTarget(container, inner1, false)).toBeNull();
      expect(resolveWrapTarget(container, byId('first'), true)).toBe(inner2);
    });

    it('should leave an element outside the container to the browser', () => {
      const outside = document.createElement('button');

      document.body.appendChild(outside);

      expect(resolveWrapTarget(container, outside, false)).toBeNull();
      outside.remove();
    });
  });

  it('should return the container when there are no tab stops', () => {
    build('<p>nothing</p>');

    expect(resolveWrapTarget(container, container, false)).toBe(container);
    expect(resolveWrapTarget(container, container, true)).toBe(container);
  });

  it('should leave a focused non-stop to the browser when there are no tab stops', () => {
    build('<h2 id="heading" tabindex="-1">title</h2>');

    expect(resolveWrapTarget(container, byId('heading'), false)).toBeNull();
    expect(resolveWrapTarget(container, byId('heading'), true)).toBeNull();
  });

  it('should return the only stop in both directions', () => {
    build('<button id="only"></button>');

    expect(resolveWrapTarget(container, byId('only'), false)?.id).toBe('only');
    expect(resolveWrapTarget(container, byId('only'), true)?.id).toBe('only');
  });

  describe('focusStopFrom()', () => {
    // A `div` with no `tabindex` ignores `focus()`, as a scroll container does in Safari.
    beforeEach(() => {
      build(`
        <div id="refuses-first"></div>
        <input id="first">
        <div id="refuses-middle"></div>
        <input id="last">
        <div id="refuses-last"></div>
      `);
    });

    const active = () => document.activeElement;
    const stopsOf = (...ids: string[]) => ids.map(id => byId(id));

    it('should focus the given stop when it takes the focus', () => {
      const stops = stopsOf('first', 'last');

      expect(focusStopFrom(stops, byId('last'), false, active)?.id).toBe('last');
      expect(document.activeElement).toBe(byId('last'));
    });

    it('should pass over a stop that does not take the focus, forwards', () => {
      const stops = stopsOf('refuses-first', 'first', 'last');

      byId('last').focus();

      expect(focusStopFrom(stops, byId('refuses-first'), false, active)?.id).toBe('first');
      expect(document.activeElement).toBe(byId('first'));
    });

    it('should pass over a stop that does not take the focus, backwards', () => {
      const stops = stopsOf('first', 'refuses-middle', 'last', 'refuses-last');

      byId('first').focus();

      expect(focusStopFrom(stops, byId('refuses-last'), true, active)?.id).toBe('last');
      expect(focusStopFrom(stops, byId('refuses-middle'), true, active)?.id).toBe('first');
    });

    it('should wrap past the end of the list to find a stop that takes the focus', () => {
      const stops = stopsOf('first', 'refuses-last');

      byId('first').focus();

      // The only stop that takes the focus is the one that has it, so the focus stays.
      expect(focusStopFrom(stops, byId('refuses-last'), false, active)?.id).toBe('first');
      expect(focusStopFrom(stops, byId('refuses-last'), true, active)?.id).toBe('first');
    });

    it('should return null and leave the focus alone when no stop takes it', () => {
      const stops = stopsOf('refuses-first', 'refuses-last');

      byId('first').focus();

      expect(focusStopFrom(stops, byId('refuses-first'), false, active)).toBeNull();
      expect(document.activeElement).toBe(byId('first'));
    });
  });
});
