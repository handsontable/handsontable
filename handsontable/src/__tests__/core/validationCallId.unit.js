import Core from 'handsontable/core';
import { registerCellType, TextCellType } from 'handsontable/cellTypes';
import { registerRenderer, baseRenderer, textRenderer } from 'handsontable/renderers';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

registerCellType(TextCellType);
registerRenderer(baseRenderer);
registerRenderer(textRenderer);

/**
 * @param {HTMLElement} container Host element.
 * @param {object} settings Handsontable settings.
 * @returns {Core} An initialized Core instance.
 */
function createHot(container, settings) {
  const core = new Core(container, {
    theme: 'ht-theme-main',
    licenseKey: TEST_LICENSE_KEY,
    ...settings,
  });

  core.init();

  return core;
}

/**
 * Lets the validator microtasks, and what their answers queue, run.
 */
async function flush() {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}

/**
 * `Core#_getValidationCallId()` names the `validateCell()` call whose `beforeValidate` or `postAfterValidate`
 * runs now, so a listener can tell the answer to its own call from the answer to another call for the same cell.
 */
describe('Core#_getValidationCallId', () => {
  let container;
  let core;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    core = null;
  });

  afterEach(() => {
    if (core && !core.isDestroyed) {
      core.destroy();
    }

    container.remove();
  });

  it('reports the same id in both hooks of one call and a new id for each call', async() => {
    const requested = [];
    const answered = [];

    core = createHot(container, {
      data: [['a'], ['b']],
      validator: (value, callback) => callback(true),
    });
    core.addHook('beforeValidate', (value) => {
      requested.push([value, core._getValidationCallId()]);
    });
    core.addHook('postAfterValidate', (valid, value) => {
      answered.push([value, core._getValidationCallId()]);
    });

    core.validateCell('a', core.getCellMeta(0, 0), () => {}, 'edit');
    core.validateCell('a', core.getCellMeta(0, 0), () => {}, 'edit');
    await flush();

    expect(requested).toHaveLength(2);
    expect(typeof requested[0][1]).toBe('number');
    expect(requested[1][1]).not.toBe(requested[0][1]);
    expect(answered).toEqual(requested);
  });

  it('is null outside the hooks, also while a call waits for its validator', async() => {
    let finish;

    core = createHot(container, {
      data: [['a']],
      validator: (value, callback) => {
        finish = callback;
      },
    });

    expect(core._getValidationCallId()).toBeNull();

    core.validateCell('a', core.getCellMeta(0, 0), () => {}, 'edit');

    expect(core._getValidationCallId()).toBeNull();

    await flush();
    finish(true);
    await flush();

    expect(core._getValidationCallId()).toBeNull();
  });

  it('is restored after a call made from a beforeValidate listener of another call', async() => {
    const requested = [];
    const answered = [];
    let nested = false;

    core = createHot(container, {
      data: [['a'], ['b']],
      validator: (value, callback) => callback(true),
    });
    core.addHook('beforeValidate', (value) => {
      if (value === 'a' && !nested) {
        nested = true;
        core.validateCell('b', core.getCellMeta(1, 0), () => {}, 'edit');
      }

      requested.push([value, core._getValidationCallId()]);
    });
    core.addHook('postAfterValidate', (valid, value) => {
      answered.push([value, core._getValidationCallId()]);
    });

    core.validateCell('a', core.getCellMeta(0, 0), () => {}, 'edit');
    await flush();

    const idOf = (list, value) => list.find(([listed]) => listed === value)[1];

    expect(idOf(requested, 'a')).not.toBe(idOf(requested, 'b'));
    expect(idOf(answered, 'a')).toBe(idOf(requested, 'a'));
    expect(idOf(answered, 'b')).toBe(idOf(requested, 'b'));
  });

  it('is restored after a call made from a postAfterValidate listener of another call', async() => {
    const answered = [];
    let nested = false;

    core = createHot(container, {
      data: [['a'], ['b']],
      validator: (value, callback) => callback(true),
    });
    core.addHook('postAfterValidate', (valid, value) => {
      const before = core._getValidationCallId();

      if (value === 'a' && !nested) {
        nested = true;
        core.validateCell('b', core.getCellMeta(1, 0), () => {}, 'edit');
      }

      answered.push([value, before, core._getValidationCallId()]);
    });

    core.validateCell('a', core.getCellMeta(0, 0), () => {}, 'edit');
    await flush();

    const [, idBefore, idAfter] = answered.find(([value]) => value === 'a');

    expect(idAfter).toBe(idBefore);
  });
});
