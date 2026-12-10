import { createIconHostStub, createTestContext, countListeners } from '../../__tests__/testContext';
import { createButton } from '../button';
import { createCheckbox } from '../checkbox';
import { createRadioGroup } from '../radioGroup';
import { createSearchInput, createTextarea, createTextInput } from '../textInput';

describe('the icons of the controls', () => {
  it('are drawn by the theme of the context icon host', async() => {
    const { createIcon, iconHost } = createIconHostStub();
    const context = createTestContext({ iconHost });

    createButton({ ...context, label: 'Export', icon: 'search' });
    createSearchInput({ ...context, id: 's', label: 'Search' });
    createCheckbox({ ...context, label: 'A' });
    createRadioGroup({ ...context, name: 'g', legend: 'L', options: [{ value: 'a', label: 'A' }] });

    expect(createIcon.mock.calls.map(([name]) => name)).toEqual(['search', 'search', 'checkbox', 'radio']);
  });

  it('carry the icons revision of the theme that drew them, so a later `syncIcon()` keeps them', async() => {
    const { iconHost } = createIconHostStub();
    const button = createButton({ ...createTestContext({ iconHost }), label: 'Export', icon: 'search' });

    expect(button.element.querySelector('i')?.dataset.htIconsRevision).toBe('1');
  });

  it('carry no icons revision when no theme drew them', async() => {
    const button = createButton({ ...createTestContext(), label: 'Export', icon: 'search' });

    expect(button.element.querySelector('i')?.dataset.htIconsRevision).toBeUndefined();
  });
});

describe('destroy()', () => {
  it('removes every activation listener of a button and the element', async() => {
    const context = createTestContext();
    const host = document.createElement('div');
    const button = createButton({ ...context, label: 'A' });
    const callback = jest.fn();

    host.appendChild(button.element);
    button.onActivate(callback);
    button.onActivate(callback);

    expect(countListeners(context.eventManager, button.element)).toBe(2);

    button.destroy();
    button.element.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(countListeners(context.eventManager, button.element)).toBe(0);
    expect(callback).not.toHaveBeenCalled();
    expect(host.childElementCount).toBe(0);
  });

  it('removes the element of every other control', async() => {
    const context = createTestContext();
    const host = document.createElement('div');
    const handles = [
      createTextInput({ ...context, id: 't', label: 'T' }),
      createTextarea({ ...context, id: 'a', label: 'A' }),
      createCheckbox({ ...context, label: 'C' }),
      createRadioGroup({ ...context, name: 'g', legend: 'L', options: [{ value: 'a', label: 'A' }] }),
    ];

    handles.forEach(handle => host.appendChild(handle.element));
    handles.forEach(handle => handle.destroy());

    expect(host.childElementCount).toBe(0);
  });
});

describe('the controls with ariaTags off', () => {
  const context = () => createTestContext({ ariaTags: false });

  it('keep the radio group name and native disabled state, and write no ARIA', async() => {
    const group = createRadioGroup({
      ...context(), name: 'g', legend: 'Combine', options: [{ value: 'a', label: 'A' }], disabled: true,
    });

    expect(group.element.querySelector('legend')!.textContent).toBe('Combine');
    expect(group.element.disabled).toBe(true);
    // The decorative icons keep `aria-hidden`, as every icon of the grid does; the controls carry no ARIA.
    const controls = [group.element, ...Array.from(group.element.querySelectorAll('input'))];

    controls.forEach((element) => {
      expect(Array.from(element.attributes).filter(({ name }) => name.startsWith('aria-'))).toEqual([]);
    });
  });

  it('keep the textarea and search names, and write no aria-invalid', async() => {
    const textarea = createTextarea({ ...context(), id: 'ta', label: 'Comment' });
    const search = createSearchInput({ ...context(), id: 'se', label: 'Search' });

    textarea.setInvalid('Wrong');
    search.setInvalid('Wrong');

    expect(textarea.control.labels![0].textContent).toBe('Comment');
    expect(search.control.labels![0].textContent).toBe('Search');
    expect(textarea.control.hasAttribute('aria-invalid')).toBe(false);
    expect(search.control.hasAttribute('aria-invalid')).toBe(false);
    expect(textarea.control.getAttribute('aria-describedby')).toBe('ta-error');
  });
});
