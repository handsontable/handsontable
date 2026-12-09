import { createStartPrompt } from '../startPrompt';
import { countListeners, createTestPivotContext } from './testContext';

describe('createStartPrompt', () => {
  let roots: HTMLElement[] = [];

  /**
   * Puts a prompt in the document until the test ends.
   *
   * @param {HTMLElement} root The prompt element.
   */
  function attach(root: HTMLElement): void {
    document.body.append(root);
    roots.push(root);
  }

  afterEach(() => {
    roots.forEach(root => root.remove());
    roots = [];
  });

  it('block: an icon, the heading, the help text, then Guide me (primary) over Start from scratch', async() => {
    const onGuide = jest.fn();
    const onScratch = jest.fn();
    const { root, guide, scratch } = createStartPrompt(createTestPivotContext(), {
      layout: 'block', onGuide, onScratch, guideAvailable: true,
    });

    attach(root);

    expect(root.className).toBe('ht-pivot-start ht-pivot-start--block');
    expect(root.getAttribute('role')).toBe('group');
    expect(root.querySelector('.ht-pivot-start__icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('.ht-pivot-start__icon')?.classList.contains('ht-icon-pivot-columns')).toBe(true);

    const heading = root.querySelector('.ht-pivot-start__heading') as HTMLElement;
    const help = root.querySelector('.ht-pivot-start__help') as HTMLElement;

    expect(heading.textContent).toBe('Create a pivot table');
    expect(help.textContent).toBe('Group rows and total values to see patterns.');
    expect(document.getElementById(root.getAttribute('aria-labelledby') as string)).toBe(heading);
    expect(document.getElementById(root.getAttribute('aria-describedby') as string)).toBe(help);
    expect([...root.querySelectorAll('button')]).toEqual([guide, scratch]);
    expect(guide.type).toBe('button');
    expect(guide.textContent).toBe('Guide me');
    expect(guide.className).toBe('ht-button ht-button--primary ht-pivot-start__guide');
    expect(guide.getAttribute('aria-haspopup')).toBe('dialog');
    expect(guide.hidden).toBe(false);
    expect(guide.tabIndex).toBe(0);
    expect(scratch.type).toBe('button');
    expect(scratch.textContent).toBe('Start from scratch');
    expect(scratch.className).toBe('ht-button ht-button--secondary ht-pivot-start__scratch');

    guide.click();
    scratch.click();
    expect(onGuide).toHaveBeenCalledTimes(1);
    expect(onScratch).toHaveBeenCalledTimes(1);
  });

  it('row: the heading as a label before the two buttons, naming the group; no icon or help text', async() => {
    const { root } = createStartPrompt(createTestPivotContext(), {
      layout: 'row', onGuide: () => {}, onScratch: () => {}, guideAvailable: true,
    });

    attach(root);

    expect(root.className).toBe('ht-pivot-start ht-pivot-start--row');
    expect([...root.children].map(el => el.className)).toEqual([
      'ht-pivot-start__heading',
      'ht-button ht-button--primary ht-pivot-start__guide',
      'ht-button ht-button--secondary ht-pivot-start__scratch',
    ]);
    expect(document.getElementById(root.getAttribute('aria-labelledby') as string)?.textContent)
      .toBe('Create a pivot table');
    expect(root.hasAttribute('aria-describedby')).toBe(false);
  });

  it('gives each prompt its own ids', async() => {
    const ctx = createTestPivotContext();
    const a = createStartPrompt(ctx, { layout: 'block', onGuide: () => {}, onScratch: () => {} });
    const b = createStartPrompt(ctx, { layout: 'block', onGuide: () => {}, onScratch: () => {} });

    expect(a.root.getAttribute('aria-labelledby')).not.toBe(b.root.getAttribute('aria-labelledby'));
  });

  it('keeps Guide me hidden and out of the Tab order while the context offers no guide', async() => {
    const onGuide = jest.fn();
    const { root, guide, scratch } = createStartPrompt(createTestPivotContext({ guide: false }), {
      layout: 'block', onGuide, onScratch: () => {},
    });

    expect(root.contains(guide)).toBe(true);
    expect(guide.hidden).toBe(true);
    expect(guide.tabIndex).toBe(-1);
    expect(scratch.hidden).toBe(false);
  });

  it('keeps Guide me hidden when the wizard option is off, whatever the availability', async() => {
    const { guide } = createStartPrompt(createTestPivotContext({ wizard: false }), {
      layout: 'row', onGuide: () => {}, onScratch: () => {}, guideAvailable: true,
    });

    expect(guide.hidden).toBe(true);
    expect(guide.tabIndex).toBe(-1);
  });

  it('shows Guide me when the context offers the guide', async() => {
    const { guide } = createStartPrompt(createTestPivotContext(), {
      layout: 'block', onGuide: () => {}, onScratch: () => {},
    });

    expect(guide.hidden).toBe(false);
    expect(guide.tabIndex).toBe(0);
  });

  it('writes no role and no ARIA relation with ariaTags off', async() => {
    const ctx = createTestPivotContext();

    ctx.ui.ariaTags = false;

    const { root, guide } = createStartPrompt(ctx, {
      layout: 'block', onGuide: () => {}, onScratch: () => {}, guideAvailable: true,
    });

    expect(root.hasAttribute('role')).toBe(false);
    expect(root.hasAttribute('aria-labelledby')).toBe(false);
    expect(root.hasAttribute('aria-describedby')).toBe(false);
    expect(guide.hasAttribute('aria-haspopup')).toBe(false);
  });

  it('removes the buttons\' listeners and the element on destroy()', async() => {
    const ctx = createTestPivotContext();
    const onScratch = jest.fn();
    const prompt = createStartPrompt(ctx, { layout: 'block', onGuide: () => {}, onScratch });

    attach(prompt.root);
    prompt.destroy();
    prompt.scratch.click();

    expect(prompt.root.isConnected).toBe(false);
    expect(countListeners(ctx.eventManager, prompt.scratch)).toBe(0);
    expect(countListeners(ctx.eventManager, prompt.guide)).toBe(0);
    expect(onScratch).not.toHaveBeenCalled();
  });
});
