import Handsontable from 'handsontable';
import type {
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
  hidden(column) {
    return column === 0;
  },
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
const sectionsSettings: DropdownMenuSettings = { items: [], sections: [noteSection, cleanupSection] };

cleanupSection.render(document.createElement('fieldset'), sectionContext);

new Handsontable(document.createElement('div'), {
  dropdownMenu: sectionsSettings,
});

new Handsontable(document.createElement('div'), {
  dropdownMenu: { sections: null },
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
