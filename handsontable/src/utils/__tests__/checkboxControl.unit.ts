import { removeCheckboxControl, syncCheckboxControl } from '../checkboxControl';
import type { IconHost } from '../../themes/engine/icons';

const CLASSES = { box: 'myBox', input: 'myInput', icon: 'myIcon', hidden: 'myHidden' };
const STATE = { checked: false, indeterminate: false, disabled: false, label: 'Select all' };

function createHost(): IconHost {
  return { rootDocument: document, themeManager: undefined } as unknown as IconHost;
}

describe('syncCheckboxControl', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    container.appendChild(document.createElement('span')).className = 'label';
  });

  it('should build the checkbox renderer markup before the first child', () => {
    const input = syncCheckboxControl(createHost(), container, CLASSES, STATE, true);
    const box = container.firstElementChild as HTMLElement;

    expect(box.tagName).toBe('SPAN');
    expect(box.className).toBe('htCheckboxRendererBox myBox');
    expect(box.firstElementChild).toBe(input);
    expect(input.type).toBe('checkbox');
    expect(input.tabIndex).toBe(-1);
    expect(input.className).toBe('htCheckboxRendererInput myInput');
    expect(box.querySelector('.myIcon')?.classList.contains('ht-icon-checkbox')).toBe(true);
    expect(container.lastElementChild?.className).toBe('label');
  });

  it('should insert a new checkbox before the given node', () => {
    const label = container.firstChild;
    const after = container.appendChild(document.createElement('span'));

    syncCheckboxControl(createHost(), container, CLASSES, STATE, true, after);

    expect(container.firstChild).toBe(label);
    expect(after.previousElementSibling?.classList.contains('myBox')).toBe(true);
  });

  it('should keep the same nodes on a second render and write the new state', () => {
    const host = createHost();
    const input = syncCheckboxControl(host, container, CLASSES, STATE, true);
    const box = input.parentElement;
    const next = syncCheckboxControl(host, container, CLASSES, { ...STATE, checked: true, disabled: true }, true);

    expect(next).toBe(input);
    expect(next.parentElement).toBe(box);
    expect(container.querySelectorAll('.myBox').length).toBe(1);
    expect(next.checked).toBe(true);
    expect(next.disabled).toBe(true);
    expect(next.getAttribute('aria-checked')).toBe('true');
  });

  it('should show the dash icon and the mixed state when indeterminate', () => {
    const input = syncCheckboxControl(createHost(), container, CLASSES, { ...STATE, indeterminate: true }, true);
    const icons = container.querySelectorAll('.myIcon');

    expect(input.indeterminate).toBe(true);
    expect(input.getAttribute('aria-checked')).toBe('mixed');
    expect(icons.length).toBe(1);
    expect(icons[0].classList.contains('ht-icon-collapse-off')).toBe(true);
  });

  it('should toggle the hidden class only when the plugin declares one', () => {
    const input = syncCheckboxControl(createHost(), container, CLASSES, { ...STATE, hidden: true }, true);

    expect(input.classList.contains('myHidden')).toBe(true);

    syncCheckboxControl(createHost(), container, CLASSES, { ...STATE, hidden: false }, true);

    expect(input.classList.contains('myHidden')).toBe(false);
  });

  it('should write the label and the checked state only while ariaTags is on', () => {
    const input = syncCheckboxControl(createHost(), container, CLASSES, STATE, true);

    expect(input.getAttribute('aria-label')).toBe('Select all');
    expect(input.getAttribute('aria-checked')).toBe('false');

    syncCheckboxControl(createHost(), container, CLASSES, STATE, false);

    expect(input.hasAttribute('aria-label')).toBe(false);
    expect(input.hasAttribute('aria-checked')).toBe(false);
  });

  it('should rebuild a wrapper that lost its input', () => {
    const input = syncCheckboxControl(createHost(), container, CLASSES, STATE, true);

    input.remove();

    const rebuilt = syncCheckboxControl(createHost(), container, CLASSES, STATE, true);

    expect(rebuilt).not.toBe(input);
    expect(container.querySelectorAll('.myBox').length).toBe(1);
    expect(container.firstElementChild).toBe(rebuilt.parentElement);
    expect(container.lastElementChild?.className).toBe('label');
  });
});

describe('removeCheckboxControl', () => {
  it('should remove only the wrapper of the given class', () => {
    const container = document.createElement('div');

    syncCheckboxControl(createHost(), container, CLASSES, STATE, true);
    container.appendChild(document.createElement('span')).className = 'otherBox';

    removeCheckboxControl(container, 'myBox');
    removeCheckboxControl(null, 'myBox');

    expect(container.querySelector('.myBox')).toBeNull();
    expect(container.querySelector('.otherBox')).not.toBeNull();
  });
});
