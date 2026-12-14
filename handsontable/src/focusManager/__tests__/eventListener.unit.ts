import { useEventListener } from '../eventListener';

describe('focusManager useEventListener', () => {
  it('should remove the listeners of the parent window after the parent page removed the grid\'s frame', () => {
    const frame = document.createElement('iframe');

    document.body.appendChild(frame);

    const frameWindow = frame.contentWindow!;
    const onClick = jest.fn();
    const onClickCapture = jest.fn();
    const onFocus = jest.fn();
    const onTabKeyDown = jest.fn();
    const listener = useEventListener(frameWindow, { onClick, onClickCapture, onFocus, onTabKeyDown });

    listener.mount();
    document.documentElement.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClickCapture).toHaveBeenCalledTimes(1);

    frame.remove();
    listener.unmount();

    document.documentElement.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.documentElement.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClickCapture).toHaveBeenCalledTimes(1);
    expect(onFocus).not.toHaveBeenCalled();
    expect(onTabKeyDown).not.toHaveBeenCalled();
  });

  it('should remove the listeners once, so a second unmount does nothing', () => {
    const onClick = jest.fn();
    const listener = useEventListener(window, { onClick });
    const removeSpy = jest.spyOn(document.documentElement, 'removeEventListener');

    listener.mount();
    listener.unmount();
    listener.unmount();

    expect(removeSpy.mock.calls.filter(([type]) => type === 'click')).toHaveLength(1);

    removeSpy.mockRestore();
  });
});
