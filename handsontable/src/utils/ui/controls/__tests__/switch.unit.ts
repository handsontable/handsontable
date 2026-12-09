import { countListeners, createTestContext } from '../../__tests__/testContext';
import { createSwitch } from '../switch';

describe('createSwitch', () => {
  it('builds a native button with a track, a thumb, and its label as the name', async() => {
    const { element, control } = createSwitch({ ...createTestContext(), label: 'Pivot' });

    expect(element).toBe(control);
    expect(element.tagName).toBe('BUTTON');
    expect(element.type).toBe('button');
    expect(element.className).toBe('ht-switch');
    expect(element.querySelector('.ht-switch__track .ht-switch__thumb')).not.toBe(null);
    expect(element.querySelector('.ht-switch__label')?.textContent).toBe('Pivot');
    expect(element.textContent).toBe('Pivot');
    expect(element.hasAttribute('aria-label')).toBe(false);
  });

  it('is a switch that is off by default, with the state in data-ht-checked and aria-checked', async() => {
    const off = createSwitch({ ...createTestContext(), label: 'Pivot' });
    const on = createSwitch({ ...createTestContext(), label: 'Pivot', checked: true });

    expect(off.element.getAttribute('role')).toBe('switch');
    expect(off.element.getAttribute('aria-checked')).toBe('false');
    expect(off.element.hasAttribute('data-ht-checked')).toBe(false);
    expect(off.getChecked()).toBe(false);
    expect(on.element.getAttribute('aria-checked')).toBe('true');
    expect(on.element.hasAttribute('data-ht-checked')).toBe(true);
    expect(on.getChecked()).toBe(true);
  });

  it('writes no role and no ARIA state with ariaTags off, and keeps the state', async() => {
    const handle = createSwitch({ ...createTestContext({ ariaTags: false }), label: 'Pivot', checked: true });

    expect(handle.element.hasAttribute('role')).toBe(false);
    expect(handle.element.hasAttribute('aria-checked')).toBe(false);
    expect(handle.getChecked()).toBe(true);

    handle.element.click();

    expect(handle.element.hasAttribute('aria-checked')).toBe(false);
    expect(handle.getChecked()).toBe(false);
  });

  it('turns over on a click and runs every callback with the new state', async() => {
    const handle = createSwitch({ ...createTestContext(), label: 'Pivot' });
    const first = jest.fn();
    const second = jest.fn();

    handle.onToggle(first);
    handle.onToggle(second);
    handle.element.click();

    expect(handle.getChecked()).toBe(true);
    expect(handle.element.getAttribute('aria-checked')).toBe('true');
    expect(first).toHaveBeenCalledTimes(1);
    expect(first.mock.calls[0][0]).toBe(true);
    expect(first.mock.calls[0][1]).toBeInstanceOf(Event);
    expect(second).toHaveBeenCalledTimes(1);

    handle.element.click();

    expect(handle.getChecked()).toBe(false);
    expect(first).toHaveBeenLastCalledWith(false, expect.any(Event));
  });

  it('writes the state through setChecked() without running the callbacks', async() => {
    const handle = createSwitch({ ...createTestContext(), label: 'Pivot' });
    const callback = jest.fn();

    handle.onToggle(callback);
    handle.setChecked(true);

    expect(handle.getChecked()).toBe(true);
    expect(handle.element.getAttribute('aria-checked')).toBe('true');
    expect(callback).not.toHaveBeenCalled();
  });

  it('does not turn over while it is disabled', async() => {
    const handle = createSwitch({ ...createTestContext(), label: 'Pivot', disabled: true });
    const callback = jest.fn();

    handle.onToggle(callback);
    handle.element.click();

    expect(handle.element.disabled).toBe(true);
    expect(handle.getChecked()).toBe(false);
    expect(callback).not.toHaveBeenCalled();

    handle.setDisabled(false);
    handle.element.click();

    expect(handle.getChecked()).toBe(true);
  });

  it('appends the extra class names and replaces the text through setLabel()', async() => {
    const handle = createSwitch({ ...createTestContext(), label: 'Pivot', className: 'host__switch' });

    handle.setLabel('Pivot view');

    expect(handle.element.className).toBe('ht-switch host__switch');
    expect(handle.element.textContent).toBe('Pivot view');
  });

  it('moves the focus to the button through focus()', async() => {
    const handle = createSwitch({ ...createTestContext(), label: 'Pivot' });

    document.body.appendChild(handle.element);
    handle.focus();

    expect(document.activeElement).toBe(handle.element);

    handle.destroy();
  });

  it('removes its listener and its element on destroy()', async() => {
    const context = createTestContext();
    const handle = createSwitch({ ...context, label: 'Pivot' });
    const callback = jest.fn();

    document.body.appendChild(handle.element);
    handle.onToggle(callback);

    expect(countListeners(context.eventManager, handle.element)).toBe(1);

    handle.destroy();
    handle.element.click();

    expect(countListeners(context.eventManager, handle.element)).toBe(0);
    expect(handle.element.isConnected).toBe(false);
    expect(callback).not.toHaveBeenCalled();
  });
});
