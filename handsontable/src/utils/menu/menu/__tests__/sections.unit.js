import { getTabbableSectionElements, mountMenuSections } from '../sections';

describe('menu sections', () => {
  let panel;

  /**
   * Builds a panel from markup.
   *
   * @param {string} markup The panel's content.
   * @returns {HTMLElement}
   */
  function buildPanel(markup) {
    panel = document.createElement('div');
    panel.innerHTML = markup;
    document.body.appendChild(panel);

    return panel;
  }

  afterEach(() => {
    panel?.remove();
    panel = null;
  });

  describe('getTabbableSectionElements()', () => {
    it('should list the summary of a disclosure and an editable element', () => {
      buildPanel(`
        <details open>
          <summary data-id="summary">More</summary>
          <input data-id="inside">
        </details>
        <div contenteditable data-id="editable"></div>
        <div contenteditable="true" data-id="editable-true"></div>
        <div contenteditable="false" data-id="not-editable"></div>
        <div contenteditable tabindex="-1" data-id="editable-off"></div>
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id))
        .toEqual(['summary', 'inside', 'editable', 'editable-true']);
    });

    it('should leave out the controls of a closed disclosure, and keep its summary', () => {
      buildPanel(`
        <details>
          <summary data-id="summary"><button data-id="in-summary">Help</button></summary>
          <input data-id="closed">
          <details open><summary data-id="nested-summary">Nested</summary></details>
        </details>
        <input data-id="after">
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id))
        .toEqual(['summary', 'in-summary', 'after']);
    });

    it('should list only the first summary of a disclosure', () => {
      buildPanel(`
        <details open>
          <summary data-id="first">First</summary>
          <summary data-id="second">Second</summary>
        </details>
        <summary data-id="stray">Stray</summary>
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id)).toEqual(['first']);
    });

    it('should keep a group of radio buttons of each form as a stop of its own', () => {
      buildPanel(`
        <form>
          <input type="radio" name="a" data-id="form1-first">
          <input type="radio" name="a" data-id="form1-second">
        </form>
        <form>
          <input type="radio" name="a" data-id="form2-first">
          <input type="radio" name="a" checked data-id="form2-checked">
        </form>
        <input type="radio" name="a" data-id="no-form">
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id))
        .toEqual(['form1-first', 'form2-checked', 'no-form']);
    });

    it('should list the controls a Tab reaches, in document order', () => {
      buildPanel(`
        <input data-id="field">
        <button data-id="save">Save</button>
        <a href="#" data-id="link">Link</a>
        <span tabindex="0" data-id="custom">Custom</span>
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id)).toEqual(['field', 'save', 'link', 'custom']);
    });

    it('should leave out disabled, hidden and negative tabindex controls', () => {
      buildPanel(`
        <input data-id="kept">
        <input disabled data-id="disabled">
        <input type="hidden" data-id="hiddenInput">
        <button tabindex="-1" data-id="outOfOrder">X</button>
        <div hidden><input data-id="hiddenParent"></div>
        <div style="display: none"><input data-id="notDisplayed"></div>
        <div style="visibility: hidden"><input data-id="invisible"></div>
        <a data-id="noHref">No href</a>
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id)).toEqual(['kept']);
    });

    it('should leave out the controls of a disabled fieldset and of an inert element', () => {
      buildPanel(`
        <fieldset disabled><input data-id="inDisabledFieldset"></fieldset>
        <div inert><button data-id="inInert">X</button></div>
        <button data-id="kept">Kept</button>
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id)).toEqual(['kept']);
    });

    it('should count a named radio group as one stop on its checked button', () => {
      buildPanel(`
        <input type="radio" name="size" value="s" data-id="s">
        <input type="radio" name="size" value="m" data-id="m" checked>
        <input type="radio" name="size" value="l" data-id="l">
        <button data-id="save">Save</button>
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id)).toEqual(['m', 'save']);
    });

    it('should count a named radio group with nothing checked as one stop on its first button', () => {
      buildPanel(`
        <input type="radio" name="size" data-id="s">
        <input type="radio" name="size" data-id="m">
        <input type="radio" name="other" data-id="other">
        <input type="radio" data-id="unnamed1">
        <input type="radio" data-id="unnamed2">
      `);

      expect(getTabbableSectionElements(panel).map(el => el.dataset.id))
        .toEqual(['s', 'other', 'unnamed1', 'unnamed2']);
    });
  });

  describe('mountMenuSections()', () => {
    it('should keep the cleanups of the sections drawn before a render() threw', () => {
      const parent = buildPanel('');
      const cleanup = jest.fn();
      const mounted = { element: document.createElement('div'), cleanups: [] };

      expect(() => mountMenuSections(parent, [
        { key: 'first', title: 'First', render: () => cleanup },
        { key: 'broken', title: 'Broken', render() { throw new Error('render failed'); } },
      ], mounted)).toThrowError('render failed');
      expect(mounted.cleanups).toEqual([cleanup]);
      expect(mounted.element.parentElement).toBe(parent);
    });
  });
});
