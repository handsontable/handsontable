import { useRecorder } from '../recorder';

describe('shortcuts useRecorder', () => {
  it('should remove the listeners of the parent window after the parent page removed the grid\'s frame', () => {
    const frame = document.createElement('iframe');

    document.body.appendChild(frame);

    const handleEvent = jest.fn(() => true);
    const recorder = useRecorder(frame.contentWindow!, handleEvent, () => {}, () => {}, () => false);

    recorder.mount();
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));

    expect(handleEvent).toHaveBeenCalledTimes(1);

    const removeSpy = jest.spyOn(document.documentElement, 'removeEventListener');

    frame.remove();
    recorder.unmount();

    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));

    expect(handleEvent).toHaveBeenCalledTimes(1);
    expect(removeSpy.mock.calls.map(([type]) => type).sort()).toEqual(['blur', 'keydown', 'keydown', 'keyup']);

    removeSpy.mockRestore();
  });

  it('should release the shared modifier key listeners of a document once its last recorder unmounts', () => {
    const frame = document.createElement('iframe');

    document.body.appendChild(frame);

    const frameDocument = frame.contentDocument!;
    const first = useRecorder(frame.contentWindow!, () => true, () => {}, () => {}, () => false);
    const second = useRecorder(frame.contentWindow!, () => true, () => {}, () => {}, () => false);
    const removeSpy = jest.spyOn(frameDocument.documentElement, 'removeEventListener');

    first.mount();
    second.mount();
    first.unmount();
    first.unmount();

    expect(removeSpy.mock.calls.filter(([type]) => type === 'keyup')).toHaveLength(0);

    second.unmount();

    expect(removeSpy.mock.calls.filter(([type]) => type === 'keyup')).toHaveLength(1);

    removeSpy.mockRestore();
    frame.remove();
  });
});
