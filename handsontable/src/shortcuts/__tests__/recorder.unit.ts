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

describe('isKeyDownInProgress', () => {
  it('is true while the recorder handles a `keydown`, from the before hook to the after hook, and false outside it', () => {
    const seen: Record<string, boolean> = {};
    const recorder = useRecorder(
      window,
      () => true,
      () => {
        seen.before = recorder.isKeyDownInProgress();
      },
      () => {
        seen.after = recorder.isKeyDownInProgress();
      },
      () => {
        seen.callback = recorder.isKeyDownInProgress();

        return false;
      },
    );

    recorder.mount();

    expect(recorder.isKeyDownInProgress()).toBe(false);

    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));

    expect(seen).toEqual({ before: true, callback: true, after: true });
    expect(recorder.isKeyDownInProgress()).toBe(false);

    recorder.unmount();
  });

  it('is false for another recorder while one recorder handles the `keydown`', () => {
    const seen: Record<string, boolean> = {};
    const recorderB = useRecorder(window, () => true, () => {}, () => {}, () => false);
    const recorderA = useRecorder(window, () => true, () => {}, () => {}, () => {
      seen.own = recorderA.isKeyDownInProgress();
      seen.other = recorderB.isKeyDownInProgress();

      return false;
    });

    recorderA.mount();
    recorderB.mount();
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));

    expect(seen).toEqual({ own: true, other: false });

    recorderA.unmount();
    recorderB.unmount();
  });

  it('stays true after a `keydown` that a shortcut dispatches inside its own `keydown` ends', () => {
    const seen: boolean[] = [];
    let nested = false;
    const recorder = useRecorder(window, () => true, () => {}, () => {
      seen.push(recorder.isKeyDownInProgress());
    }, () => {
      if (!nested) {
        nested = true;
        document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      }

      return false;
    });

    recorder.mount();
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));

    expect(seen).toEqual([true, true]);
    expect(recorder.isKeyDownInProgress()).toBe(false);

    recorder.unmount();
  });

  it('is true while a recorder whose grid does not listen dispatches the global shortcuts', () => {
    let seen = false;
    const recorder = useRecorder(window, () => false, () => {}, () => {}, () => false, () => {
      seen = recorder.isKeyDownInProgress();

      return false;
    });

    recorder.mount();
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', bubbles: true }));

    expect(seen).toBe(true);
    expect(recorder.isKeyDownInProgress()).toBe(false);

    recorder.unmount();
  });

  it('is false again after a shortcut throws', () => {
    const onError = jest.fn((event: ErrorEvent) => event.preventDefault());
    const recorder = useRecorder(window, () => true, () => {}, () => {}, () => {
      throw new Error('Broken shortcut');
    });

    window.addEventListener('error', onError);
    recorder.mount();
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));

    expect(onError).toHaveBeenCalled();
    expect(recorder.isKeyDownInProgress()).toBe(false);

    recorder.unmount();
    window.removeEventListener('error', onError);
  });
});
