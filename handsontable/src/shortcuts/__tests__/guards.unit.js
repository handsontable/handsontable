import { isKeyboardInOtherScope } from '../guards';
import { registerAsRootInstance } from '../../utils/rootInstance';

/**
 * Builds a stand-in for a grid whose focus scope manager reports the given active scope.
 *
 * @param {string|null} activeScopeId The id `getActiveScopeId()` answers.
 * @param {boolean} [isRoot=true] Whether the stand-in is registered as a root instance.
 * @returns {object}
 */
function gridWithActiveScope(activeScopeId, isRoot = true) {
  const hot = {
    getFocusScopeManager() {
      if (!isRoot) {
        throw new Error('A nested grid has no focus scope manager.');
      }

      return { getActiveScopeId: () => activeScopeId };
    },
  };

  if (isRoot) {
    registerAsRootInstance(hot);
  }

  return hot;
}

describe('isKeyboardInOtherScope', () => {
  it('answers `true` while a scope other than the grid holds the keyboard', () => {
    expect(isKeyboardInOtherScope(gridWithActiveScope('notification'))).toBe(true);
    expect(isKeyboardInOtherScope(gridWithActiveScope('custom-toolbar'))).toBe(true);
  });

  it('answers `false` while the grid scope holds the keyboard', () => {
    expect(isKeyboardInOtherScope(gridWithActiveScope('grid'))).toBe(false);
  });

  it('answers `false` when no scope was activated yet', () => {
    expect(isKeyboardInOtherScope(gridWithActiveScope(null))).toBe(false);
  });

  it('answers `false` for a nested grid without asking for a focus scope manager', () => {
    expect(isKeyboardInOtherScope(gridWithActiveScope('notification', false))).toBe(false);
  });
});
