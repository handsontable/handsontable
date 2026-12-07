import React from 'react';
import { act } from '@testing-library/react';
import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';
import { HotTable } from '../src/hotTable';
import { EditorComponent, useHotEditor } from '../src/hotEditor';
import { HotTableRef } from '../src/types';
import {
  createSpreadsheetData,
  mockElementDimensions,
  mountComponentWithRef,
} from './_helpers';
import { TEST_LICENSE_KEY } from './licenseKey';

registerAllModules();

type Surface = 'useHotEditor' | 'EditorComponent';

/**
 * The instance an application reads from its `HotTable` ref. The editor's `onOpen`
 * reads it at call time, after the grid is mounted.
 */
const grid: { hot?: Handsontable } = {};

function editorFor(surface: Surface, optOut: boolean): React.FC {
  const onOpen = () => {
    if (optOut) {
      grid.hot!.getShortcutManager().setActiveContextName('grid');
    }
  };

  if (surface === 'useHotEditor') {
    return function HookEditor() {
      useHotEditor({ onOpen });

      return <div />;
    };
  }

  return function ComponentEditor() {
    return (
      <EditorComponent onOpen={onOpen}>
        {() => <span />}
      </EditorComponent>
    );
  };
}

async function openEditor(surface: Surface, optOut: boolean): Promise<Handsontable> {
  const hot = mountComponentWithRef<HotTableRef>((
    <HotTable
      licenseKey={TEST_LICENSE_KEY}
      data={createSpreadsheetData(3, 3)}
      width={300}
      height={300}
      minRowHeights={23}
      colWidths={50}
      init={function() {
        mockElementDimensions(this.rootElement, 300, 300);
      }}
      editor={editorFor(surface, optOut)}
    />
  )).hotInstance!;

  grid.hot = hot;

  await act(async() => {
    hot.selectCell(0, 0);
    hot.getActiveEditor()!.beginEditing();
  });

  return hot;
}

describe('The shortcut context of an open React editor', () => {
  afterEach(() => {
    grid.hot = undefined;
  });

  it.each(['useHotEditor', 'EditorComponent'] as const)('is the editor context in the %s editor', async(surface) => {
    const hot = await openEditor(surface, false);

    expect(hot.getActiveEditor()!.isOpened()).toBe(true);
    expect(hot.getShortcutManager().getActiveContextName()).toBe('editor');
  });

  it('is the grid context when a useHotEditor editor activates it in onOpen', async() => {
    const hot = await openEditor('useHotEditor', true);

    expect(hot.getActiveEditor()!.isOpened()).toBe(true);
    expect(hot.getShortcutManager().getActiveContextName()).toBe('grid');
  });

  it('stays the editor context when an EditorComponent editor activates the grid context in onOpen', async() => {
    const hot = await openEditor('EditorComponent', true);

    expect(hot.getActiveEditor()!.isOpened()).toBe(true);
    expect(hot.getShortcutManager().getActiveContextName()).toBe('editor');
  });
});
