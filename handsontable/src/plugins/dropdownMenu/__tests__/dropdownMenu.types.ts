import Handsontable from 'handsontable';
import type {
  DropdownMenuContext,
  DropdownMenuEntry,
  DropdownMenuList,
  DropdownMenuSection,
  DropdownMenuSectionContext,
  DropdownMenuSettings,
} from 'handsontable/plugins/dropdownMenu';

const hot = new Handsontable(document.createElement('div'), {
  dropdownMenu: true,
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: ['row_above', 'row_below', 'remove_row'],
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: {
    items: ['row_above', 'row_below', 'remove_row']
  }
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: {
    uiContainer: document.createElement('div'),
  },
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: {
    callback(key: string, selection: unknown, clickEvent: MouseEvent) {},
  },
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: {
    callback(key: string, selection: unknown, clickEvent: MouseEvent) {},
    items: {
      sep1: '---------',
      row_above: 'row_above',
      row_below: 'row_below',
      item: {
        name() {
          return 'name';
        },
        key: 'name',
        hidden() {
          return !!(this as any).getSelectedLast();
        },
        disabled() {
          return !!(this as any).getSelectedLast();
        },
        disableSelection: true,
        isCommand: false,
        callback(key: string, selection: unknown, clickEvent: MouseEvent) {
          const isSelected = !!(this as any).getSelectedLast();

          key.toUpperCase();
          (selection as any)[0].start.row;
          clickEvent.preventDefault();
        },
        renderer(
          hot: ReturnType<typeof Handsontable>, wrapper: HTMLElement, row: number, col: number,
          prop: string | number, itemValue: unknown
        ) {
          this.key;
          hot.getSelected();

          return document.createElement('div');
        },
        submenu: {
          items: [
            { key: 'item:0', name: '' },
            { key: 'item:1', name: '' },
            { key: 'item:2', name: '' }
          ]
        },
      }
    }
  }
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: {
    callback(key: string, selection: unknown, clickEvent: MouseEvent) {},
    items: {
      sep1: '---------',
      row_above: 'row_above',
      row_below: 'row_below',
      item: {
        name: 'name',
        key: 'name',
        hidden: false,
        disabled: false,
      }
    }
  }
});

const noteSection: DropdownMenuSection = {
  key: 'note',
  title: 'Column note',
  render(element, { hot: instance, column, close }) {
    const input = element.ownerDocument.createElement('input');

    input.value = String(instance.getColHeader(column));
    element.append(input);
    close();
  },
};
const cleanupSection: DropdownMenuSection = {
  key: 'withCleanup',
  title: () => 'Translated title',
  render(element) {
    const onClick = () => {};

    element.addEventListener('click', onClick);

    return () => element.removeEventListener('click', onClick);
  },
};
const sectionContext: DropdownMenuSectionContext = { hot, column: 1, close() {} };
const listContext: DropdownMenuContext = { hot, column: 1 };
const entries: DropdownMenuEntry[] = [
  'col_left',
  '---------',
  { key: 'own', name: 'Own item', callback() {} },
  noteSection,
  cleanupSection,
];
const listFunction: DropdownMenuList = ({ hot: instance, column }) => [
  'col_left',
  ...(column === 0 || instance.countCols() === 1 ? [] : ['remove_col']),
  noteSection,
];
const objectSettings: DropdownMenuSettings = { items: listFunction, uiContainer: document.createElement('div') };

// The object form typed inline: the list function and an inline section read their parameter types from the option.
new Handsontable(document.createElement('div'), {
  dropdownMenu: {
    items: ({ hot: instance, column }) => [
      'col_left',
      ...(column === 0 || instance.countCols() === 1 ? [] : ['remove_col']),
      {
        key: 'inline',
        title: 'Inline section',
        render(element, context) {
          const shownColumn: number = context.column;

          element.append(String(shownColumn));
          context.close();
          // @ts-expect-error The context is typed: it has no such member.
          context.missing();
        },
      },
    ],
  },
});

// The object form still takes a value typed as a plain object, as it did before the list forms.
const looseSettings: object = { items: ['col_left'] };

new Handsontable(document.createElement('div'), { dropdownMenu: looseSettings });

cleanupSection.render(document.createElement('fieldset'), sectionContext);
(listFunction as (context: DropdownMenuContext) => DropdownMenuEntry[])(listContext);

new Handsontable(document.createElement('div'), {
  dropdownMenu: entries,
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: listFunction,
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: objectSettings,
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: { items: entries },
});

const dropdownMenu = hot.getPlugin('dropdownMenu');

dropdownMenu.open({ left: 0, top: 0 });
dropdownMenu.open({ left: 0, top: 0 }, { left: 10 });
dropdownMenu.open({ left: 0, top: 0 }, { right: 10 });
dropdownMenu.open({ left: 0, top: 0 }, { above: 10 });
dropdownMenu.open({ left: 0, top: 0 }, { below: 10 });
dropdownMenu.open({ left: 0, top: 0 }, { left: 10, right: 10, above: 10, below: 10 });
dropdownMenu.open(new Event('click'));
dropdownMenu.close();
dropdownMenu.executeCommand('readOnly');
