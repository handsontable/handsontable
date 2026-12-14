/* file: app.component.ts */
import { Component } from '@angular/core';
import { GridSettings, HotTableModule } from '@handsontable/angular-wrapper';
import { rendererFactory } from 'handsontable/renderers';
import { BaseEditor } from 'handsontable/editors/baseEditor';
import { registerCellType } from 'handsontable/cellTypes';
import type { CellProperties } from 'handsontable/settings';
import type Handsontable from 'handsontable/base';

/* start:skip-in-preview */
const inputData = [
  { task: 'Refactor licensing app navigation', priority: 'high',   status: 'in-progress' },
  { task: 'Theme Builder onboarding tour',     priority: 'medium', status: 'todo'        },
  { task: 'MCP server v1 release prep',        priority: 'high',   status: 'in-progress' },
  { task: 'GitHub triage rotation docs',       priority: 'low',    status: 'done'        },
  { task: 'shadcn/ui integration recipe',      priority: 'medium', status: 'todo'        },
];
/* end:skip-in-preview */

type RadioOption = { value: string; label: string } | string;

interface RadioCellProperties extends CellProperties {
  options: RadioOption[];
}

class RadioEditor extends BaseEditor {
  override init(): void {}
  override open(): void {
    // The editor shows nothing, so the grid keeps its keyboard shortcuts while it is open.
    this.hot.getShortcutManager().setActiveContextName('grid');
  }
  override close(): void {}
  override focus(): void {}
  override getValue(): string { return this.originalValue as string; }
  override setValue(value: string): void { this.originalValue = value; }
}

const radioRenderer = rendererFactory(({ instance, td, row, column, value, cellProperties }) => {
  while (td.firstChild) td.removeChild(td.firstChild);

  const options: RadioOption[] = (cellProperties as RadioCellProperties).options || [];
  const wrapper = document.createElement('div');

  wrapper.className = 'htRadioCell';
  wrapper.setAttribute('role', 'radiogroup');

  const colHeader = instance.getColHeader(column as number);

  if (colHeader) wrapper.setAttribute('aria-label', String(colHeader));

  // A cell with no editor cannot be changed by the user, so its radios are disabled the same
  // way `readOnly` disables them. `editor: false` set at any configuration level reaches the
  // cell through the cascade. Read the option directly: `getCellEditor()` throws on an editor
  // name that isn't registered, and a renderer runs on every draw.
  const isEditable = !cellProperties.readOnly &&
    cellProperties.editor !== false && cellProperties.editor !== null;

  const hasChecked = options.some((opt) => {
    const v = typeof opt === 'object' ? opt.value : opt;

    return String(v) === String(value);
  });

  const cycle = (direction: 'next' | 'prev') => {
    if (!options.length) return;
    const i = options.findIndex((opt) => {
      const v = typeof opt === 'object' ? opt.value : opt;

      return String(v) === String(value);
    });
    const last = options.length - 1;
    const next = direction === 'next'
      ? (i === last || i === -1 ? 0 : i + 1)
      : (i <= 0 ? last : i - 1);
    const newValue = typeof options[next] === 'object'
      ? (options[next] as { value: string }).value
      : (options[next] as string);

    instance.setDataAtCell(row as number, column as number, newValue);
    queueMicrotask(() => {
      const newTd = instance.getCell(row as number, column as number);

      newTd?.querySelector<HTMLInputElement>(`input[type="radio"][value="${CSS.escape(newValue)}"]`)?.focus();
    });
  };

  options.forEach((opt, idx) => {
    const optValue = typeof opt === 'object' ? opt.value : opt;
    const optLabel = typeof opt === 'object' ? opt.label : opt;
    const label = document.createElement('label');

    label.className = 'htUIRadio';

    const input = document.createElement('input');

    input.type = 'radio';
    input.className = 'htUIRadioInput';
    input.name = `radio-r${row}-c${column}`;
    input.value = optValue;
    input.checked = String(optValue) === String(value);
    input.tabIndex = (input.checked || (!hasChecked && idx === 0)) ? 0 : -1;
    input.disabled = !isEditable;

    const span = document.createElement('span');

    span.className = 'htUIRadioLabel';
    span.textContent = optLabel;

    // The checked dot is a real `<i class="ht-icon ht-icon-radio">` element (Handsontable
    // itself inserts one as the input's next sibling for its own radio UI), not a CSS
    // pseudo-element -- so the recipe must add it explicitly to get the dot.
    const icon = document.createElement('i');

    icon.className = 'ht-icon ht-icon-radio';
    icon.setAttribute('aria-hidden', 'true');

    label.appendChild(input);
    label.appendChild(icon);
    label.appendChild(span);
    wrapper.appendChild(label);

    input.addEventListener('change', (e) => {
      e.stopPropagation();
      const v = (e.target as HTMLInputElement).value;

      instance.setDataAtCell(row as number, column as number, v);
      queueMicrotask(() => {
        const newTd = instance.getCell(row as number, column as number);

        newTd?.querySelector<HTMLInputElement>(`input[type="radio"][value="${CSS.escape(v)}"]`)?.focus();
      });
    });

    // Stop mousedown so Handsontable doesn't hijack the click for cell selection - but only
    // while the radios are interactive. On a non-editable cell the click would otherwise do
    // nothing at all, leaving no way to select the cell by clicking it.
    label.addEventListener('mousedown', (e) => {
      if (isEditable) {
        e.stopPropagation();
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        instance.selectCell(row as number, column as number);

        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        cycle('next');

        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        cycle('prev');

        return;
      }
      e.stopPropagation();
    });
  });

  td.appendChild(wrapper);
  td.style.verticalAlign = 'top';
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
registerCellType('radio', { editor: RadioEditor, renderer: radioRenderer } as any);

const priorityOptions: RadioOption[] = [
  { value: 'low',    label: 'Low'    },
  { value: 'medium', label: 'Medium' },
  { value: 'high',   label: 'High'   },
];

const statusOptions: RadioOption[] = [
  { value: 'todo',        label: 'Todo'        },
  { value: 'in-progress', label: 'In progress' },
  { value: 'done',        label: 'Done'        },
];

@Component({
  standalone: true,
  imports: [HotTableModule],
  selector: 'example1-radio',
  template: `<div><hot-table [data]="data" [settings]="gridSettings"></hot-table></div>`,
})
export class AppComponent {
  readonly data = inputData;

  readonly gridSettings: GridSettings = {
    colHeaders: ['Task', 'Priority', 'Status'],
    rowHeaders: true,
    height: 'auto',
    width: '100%',
    minRowHeights: 96,
    columns: [
      { data: 'task', type: 'text', width: 300 },
      { data: 'priority', type: 'radio', width: 160, options: priorityOptions } as Handsontable.ColumnSettings,
      { data: 'status',   type: 'radio', width: 170, options: statusOptions   } as Handsontable.ColumnSettings,
    ],
    afterInit(this: Handsontable.Core) {
      this.rootElement.addEventListener('keydown', (e) => {
        if ((e.target as HTMLElement).tagName === 'INPUT') return;
        if (e.key !== 'Enter' && e.key !== 'F2') return;

        const sel = this.getSelectedLast();

        if (!sel) return;

        const [r, c] = sel;

        if (this.getCellMeta(r, c)['type'] !== 'radio') return;

        const td = this.getCell(r, c);
        const target = td?.querySelector<HTMLInputElement>('input[type="radio"]:checked')
          ?? td?.querySelector<HTMLInputElement>('input[type="radio"]');

        if (target) {
          e.stopImmediatePropagation();
          e.preventDefault();
          target.focus();
        }
      }, true);
    },
  };
}
/* end-file */

/* file: app.config.ts */
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { registerAllModules } from 'handsontable/registry';
import { HOT_GLOBAL_CONFIG, HotGlobalConfig } from '@handsontable/angular-wrapper';

registerAllModules();

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    {
      provide: HOT_GLOBAL_CONFIG,
      useValue: {
        // license: 'your-license-key', // get a key at https://handsontable.com/pricing/
      } as HotGlobalConfig,
    },
  ],
};
/* end-file */
