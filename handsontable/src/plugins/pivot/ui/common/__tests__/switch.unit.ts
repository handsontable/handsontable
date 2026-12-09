import { createPivotSwitch } from '../switch';
import { countListeners, createTestPivotContext } from './testContext';

describe('createPivotSwitch', () => {
  it('renders a named switch with a track and thumb', async() => {
    const { element } = createPivotSwitch(createTestPivotContext(), {
      on: false, onToggle: () => {}, className: 'host__switch',
    });

    expect(element.tagName).toBe('BUTTON');
    expect(element.type).toBe('button');
    expect(element.getAttribute('role')).toBe('switch');
    expect(element.getAttribute('aria-checked')).toBe('false');
    expect(element.className).toBe('ht-switch ht-pivot-switch host__switch');
    expect(element.querySelector('.ht-switch__track .ht-switch__thumb')).not.toBeNull();
    expect(element.textContent).toBe('Pivot');
  });

  it('calls onToggle on click and updates in place, never by itself', async() => {
    const onToggle = jest.fn();
    const handle = createPivotSwitch(createTestPivotContext(), { on: true, onToggle, label: 'Pivot view' });

    handle.element.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(handle.element.textContent).toBe('Pivot view');
    expect(handle.element.getAttribute('aria-checked')).toBe('true');

    handle.setOn(false);
    expect(handle.element.getAttribute('aria-checked')).toBe('false');
    expect(handle.element.hasAttribute('data-ht-checked')).toBe(false);

    handle.element.click();
    expect(onToggle).toHaveBeenCalledTimes(2);
    expect(handle.element.getAttribute('aria-checked')).toBe('false');
  });

  it('writes no role and no ARIA state with ariaTags off', async() => {
    const ctx = createTestPivotContext();

    ctx.ui.ariaTags = false;

    const handle = createPivotSwitch(ctx, { on: true, onToggle: () => {} });

    expect(handle.element.hasAttribute('role')).toBe(false);
    expect(handle.element.hasAttribute('aria-checked')).toBe(false);
    expect(handle.element.hasAttribute('data-ht-checked')).toBe(true);
  });

  it('removes its listener through the event manager on destroy()', async() => {
    const ctx = createTestPivotContext();
    const onToggle = jest.fn();
    const handle = createPivotSwitch(ctx, { on: false, onToggle });

    document.body.appendChild(handle.element);
    expect(countListeners(ctx.eventManager, handle.element)).toBe(1);

    handle.destroy();
    handle.element.click();

    expect(countListeners(ctx.eventManager, handle.element)).toBe(0);
    expect(handle.element.isConnected).toBe(false);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
