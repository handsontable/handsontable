import {
  createIcon, createIconButton, createSwapButton, createZoneLabel, playSwapTurn, setSwapButtonState,
} from '../controls';
import { countListeners, createTestPivotContext } from './testContext';

describe('createIcon', () => {
  it('creates a hidden grip icon from the theme icon set', async() => {
    const icon = createIcon(createTestPivotContext(), 'grip');

    expect(icon.className).toBe('ht-icon ht-icon-grip');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.textContent).toBe('');
  });

  it('draws the icon with the theme of the context\'s icon host', async() => {
    const themed = document.createElement('i');
    const themeManager = { createIcon: jest.fn(() => themed) };
    const ctx = createTestPivotContext();

    ctx.ui.iconHost = { rootDocument: document, themeManager } as never;

    expect(createIcon(ctx, 'swap')).toBe(themed);
    expect(themeManager.createIcon).toHaveBeenCalledWith('swap', {});
  });
});

describe('edit and delete icons', () => {
  it('creates hidden pencil and trash icons', async() => {
    const ctx = createTestPivotContext();

    expect(createIcon(ctx, 'edit').className).toBe('ht-icon ht-icon-edit');
    expect(createIcon(ctx, 'delete').className).toBe('ht-icon ht-icon-delete');
  });
});

describe('createZoneLabel', () => {
  it('puts each zone\'s own hidden icon before its text', async() => {
    const ctx = createTestPivotContext();
    const icons = (['filters', 'columns', 'rows', 'values'] as const).map((zone) => {
      const label = createZoneLabel(ctx, zone, `${zone}:`);
      const icon = label.firstElementChild as HTMLElement;

      expect(label.className).toBe('ht-pivot-zone-label');
      expect(label.textContent).toBe(`${zone}:`);
      expect(icon.getAttribute('aria-hidden')).toBe('true');

      return icon.className;
    });

    expect(icons).toEqual([
      'ht-icon ht-icon-pivot-filters ht-pivot-zone-label__icon',
      'ht-icon ht-icon-pivot-columns ht-pivot-zone-label__icon',
      'ht-icon ht-icon-pivot-rows ht-pivot-zone-label__icon',
      'ht-icon ht-icon-pivot-values ht-pivot-zone-label__icon',
    ]);
  });

  it('adds the host\'s class names', async() => {
    expect(createZoneLabel(createTestPivotContext(), 'rows', 'Rows', 'host__label').className)
      .toBe('ht-pivot-zone-label host__label');
  });
});

describe('createIconButton', () => {
  it('builds a named ghost icon button with a hidden icon', async() => {
    const { control } = createIconButton(createTestPivotContext(), {
      icon: 'plus', label: 'Add', className: 'host__add',
    });

    expect(control.type).toBe('button');
    expect(control.className).toBe('ht-button ht-button--secondary ht-button--icon-only ht-button--ghost host__add');
    expect(control.getAttribute('aria-label')).toBe('Add');
    expect(control.hasAttribute('title')).toBe(false);
    expect(control.querySelector('.ht-icon-plus')?.getAttribute('aria-hidden')).toBe('true');
    expect(control.textContent).toBe('');
  });

  it('shows the label as a tooltip when asked, and can start disabled', async() => {
    const { control } = createIconButton(createTestPivotContext(), {
      icon: 'more', label: 'More options', tooltip: true, disabled: true,
    });

    expect(control.title).toBe('More options');
    expect(control.disabled).toBe(true);
  });
});

describe('createSwapButton', () => {
  it('creates a named icon button with the swap icon that calls onSwap', async() => {
    const onSwap = jest.fn();
    const { control: button } = createSwapButton(createTestPivotContext(), { onSwap });

    expect(button.type).toBe('button');
    expect(button.classList.contains('ht-button--ghost')).toBe(true);
    expect(button.classList.contains('ht-pivot-swap')).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Swap rows and columns');
    expect(button.title).toBe('Swap rows and columns');
    expect(button.querySelector('.ht-icon-swap')?.getAttribute('aria-hidden')).toBe('true');

    button.click();
    expect(onSwap).toHaveBeenCalledTimes(1);
  });

  it('takes its own label (the wizard words)', async() => {
    const { control } = createSwapButton(createTestPivotContext(), {
      onSwap: () => {}, label: 'Swap the side and the top',
    });

    expect(control.getAttribute('aria-label')).toBe('Swap the side and the top');
  });

  it('does not call onSwap while it is disabled, and removes its listener on destroy()', async() => {
    const ctx = createTestPivotContext();
    const onSwap = jest.fn();
    const handle = createSwapButton(ctx, { onSwap });

    setSwapButtonState(ctx, handle.control, 'empty');
    handle.control.click();
    expect(onSwap).not.toHaveBeenCalled();
    expect(countListeners(ctx.eventManager, handle.control)).toBe(1);

    handle.destroy();
    expect(countListeners(ctx.eventManager, handle.control)).toBe(0);
  });
});

describe('setSwapButtonState', () => {
  it('disables the button and names the reason in the tooltip, keeping the accessible name', async() => {
    const ctx = createTestPivotContext();
    const { control: button } = createSwapButton(ctx, { onSwap: () => {} });

    setSwapButtonState(ctx, button, 'empty');
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Nothing to swap');
    expect(button.getAttribute('aria-label')).toBe('Swap rows and columns');

    setSwapButtonState(ctx, button, null);
    expect(button.disabled).toBe(false);
    expect(button.title).toBe('Swap rows and columns');
  });
});

describe('playSwapTurn', () => {
  it('turns the icon until the animation ends, and leaves no listener behind', async() => {
    const ctx = createTestPivotContext();
    const { control: button } = createSwapButton(ctx, { onSwap: () => {} });
    const listeners = countListeners(ctx.eventManager, button);

    playSwapTurn(ctx, button);
    playSwapTurn(ctx, button);
    expect(button.hasAttribute('data-ht-pivot-turning')).toBe(true);
    expect(countListeners(ctx.eventManager, button)).toBe(listeners + 1);

    button.dispatchEvent(new Event('animationend'));
    expect(button.hasAttribute('data-ht-pivot-turning')).toBe(false);
    expect(countListeners(ctx.eventManager, button)).toBe(listeners);
  });

  it('ignores a missing button', async() => {
    expect(() => playSwapTurn(createTestPivotContext(), null)).not.toThrow();
  });
});
