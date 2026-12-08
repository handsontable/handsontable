import { useRef } from 'react';
import { HotTable, HotColumn } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';
import { rendererFactory } from 'handsontable/renderers';
import { BaseEditor } from 'handsontable/editors/baseEditor';
import { registerCellType } from 'handsontable/cellTypes';
import type { CellProperties } from 'handsontable/settings';
import type Handsontable from 'handsontable/base';
import './example1.css';

registerAllModules();

type RadioOption = { value: string; label: string } | string;

interface RadioCellProperties extends CellProperties {
  options: RadioOption[];
}

class RadioEditor extends BaseEditor {
  init(): void {}
  open(): void {
    // The editor shows nothing, so the grid keeps its keyboard shortcuts while it is open.
    this.hot.getShortcutManager().setActiveContextName('grid');
  }
  close(): void {}
  focus(): void {}
  getValue(): string { return this.originalValue as string; }
  setValue(value: string): void { this.originalValue = value; }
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

registerCellType('radio', { editor: RadioEditor, renderer: radioRenderer });

interface TaskRow {
  task: string;
  priority: string;
  status: string;
}

/* start:skip-in-preview */
const data: TaskRow[] = [
  { task: 'Refactor licensing app navigation', priority: 'high',   status: 'in-progress' },
  { task: 'Theme Builder onboarding tour',     priority: 'medium', status: 'todo'        },
  { task: 'MCP server v1 release prep',        priority: 'high',   status: 'in-progress' },
  { task: 'GitHub triage rotation docs',       priority: 'low',    status: 'done'        },
  { task: 'shadcn/ui integration recipe',      priority: 'medium', status: 'todo'        },
];
/* end:skip-in-preview */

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

const ExampleComponent = () => {
  const hotRef = useRef<{ hotInstance: Handsontable.Core | null }>(null);

  const afterInit = function(this: Handsontable.Core) {
    this.rootElement.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key !== 'Enter' && e.key !== 'F2') return;

      const sel = this.getSelectedLast();

      if (!sel) return;

      const [r, c] = sel;

      if (this.getCellMeta(r, c).type !== 'radio') return;

      const td = this.getCell(r, c);
      const target = td?.querySelector<HTMLInputElement>('input[type="radio"]:checked')
        ?? td?.querySelector<HTMLInputElement>('input[type="radio"]');

      if (target) {
        e.stopImmediatePropagation();
        e.preventDefault();
        target.focus();
      }
    }, true);
  };

  return (
    <HotTable
      // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
      ref={hotRef}
      data={data}
      colHeaders={['Task', 'Priority', 'Status']}
      rowHeaders={true}
      height="auto"
      width="100%"
      minRowHeights={96}
      afterInit={afterInit}
    >
      <HotColumn data="task"     type="text"  width={300} />
      <HotColumn data="priority" type="radio" width={160} options={priorityOptions} />
      <HotColumn data="status"   type="radio" width={170} options={statusOptions} />
    </HotTable>
  );
};

export default ExampleComponent;
