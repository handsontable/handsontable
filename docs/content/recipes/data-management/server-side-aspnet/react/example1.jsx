import { useCallback, useMemo, useRef } from 'react';
import { HotTable } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';

// Declared outside the component, so the same object is passed on every render: a new `filters` object
// would reset the filters that are applied.
const filtersSettings = { panel: ['byCondition', 'buttons'], conditions: 1 };

registerAllModules();

const API_BASE = 'http://localhost:5000/api/orders';

// Serializes fetchRows query parameters into a URL the ASP.NET Core model
// binder understands.
//
// Handsontable sends:
//   sort:    { prop: 'orderNumber', order: 'asc' }  or  null
//   filters: [{ prop, conditions: [{ name, args }] }]  or  null
//
// ASP.NET Core's default model binder reads nested properties from dot
// notation and collections from bracket-indexed dot notation:
//   pageSize, sort.prop, sort.order, filters[N].prop/condition/value
function buildUrl(base, { page, pageSize, sort, filters }) {
  const params = new URLSearchParams();

  params.set('page', String(page));
  params.set('pageSize', String(pageSize));

  if (sort?.prop) {
    params.set('sort.prop', sort.prop);
    params.set('sort.order', sort.order ?? 'asc');
  }

  if (filters?.length) {
    let idx = 0;
    filters.forEach(({ prop, conditions }) => {
      (conditions || []).forEach(({ name, args }) => {
        if (!name) return;
        params.set(`filters[${idx}].prop`, prop);
        params.set(`filters[${idx}].condition`, name);
        const a = args ?? [];
        if (a[0] != null) params.set(`filters[${idx}].value`, String(a[0]));
        idx++;
      });
    });
  }

  return `${base}?${params.toString()}`;
}

const ExampleComponent = () => {
  const hotRef = useRef(null);
  const removeConfirmedRef = useRef(false);

  const fetchRows = useCallback(async ({ page, pageSize, sort, filters }, { signal }) => {
    const url = buildUrl(API_BASE, { page, pageSize, sort, filters });
    const res = await fetch(url, { signal });

    if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);

    // ASP.NET Core returns: { rows: [...], totalRows: n }
    const json = await res.json();

    return { rows: json.rows, totalRows: json.totalRows };
  }, []);

  const onRowsCreate = useCallback(async ({ rowsAmount }) => {
    const newRows = Array.from({ length: rowsAmount }, () => ({
      orderNumber: `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      customer: 'New Customer',
      status: 'pending',
      total: 0,
    }));

    const res = await fetch(`${API_BASE}/create_rows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: newRows }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Create failed: ${res.status}`);
    }

    const json = await res.json();
    const info = json.rows.map(r => `(order: ${r.orderNumber})`).join(', ');
    hotRef.current?.hotInstance?.getPlugin('notification').showMessage({
      variant: 'success',
      title: 'Row added',
      message: `Created: ${info}`,
      duration: 3000,
    });
    return json.rows;
  }, []);

  const onRowsUpdate = useCallback(async (rows) => {
    const res = await fetch(`${API_BASE}/update_rows`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rows: rows.map((r) => ({ id: r.id, changes: r.changes })),
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Update failed: ${res.status}`);
    }
  }, []);

  const onRowsRemove = useCallback(async (rowIds) => {
    const res = await fetch(`${API_BASE}/remove_rows`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rowIds }),
    });

    if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
  }, []);

  const dataProvider = useMemo(
    () => ({ rowId: 'id', fetchRows, onRowsCreate, onRowsUpdate, onRowsRemove }),
    [fetchRows, onRowsCreate, onRowsUpdate, onRowsRemove]
  );

  // beforeRowsMutation is sync (checks for strict === false return).
  // Cancel the first attempt, show a notification with Delete/Cancel actions,
  // and on Delete re-issue the remove via the DataProvider API.
  const beforeRowsMutation = useCallback((operation, payload) => {
    if (operation === 'remove' && !removeConfirmedRef.current) {
      const count = payload.rowsRemove.length;
      const hot = hotRef.current?.hotInstance;
      if (!hot) return false;

      const notification = hot.getPlugin('notification');
      const id = notification.showMessage({
        variant: 'warning',
        title: 'Delete rows',
        message: `Delete ${count} row${count !== 1 ? 's' : ''}? This cannot be undone.`,
        duration: 0,
        actions: [
          {
            label: 'Delete',
            type: 'primary',
            callback: () => {
              notification.hide(id);
              removeConfirmedRef.current = true;
              hot.getPlugin('dataProvider').removeRows(payload.rowsRemove).finally(() => {
                removeConfirmedRef.current = false;
              });
            },
          },
          {
            label: 'Cancel',
            type: 'secondary',
            callback: () => notification.hide(id),
          },
        ],
      });
      return false;
    }
  }, []);

  return (
    <div>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        ref={hotRef}
        dataProvider={dataProvider}
        beforeRowsMutation={beforeRowsMutation}
        pagination={{ pageSize: 10 }}
        columnSorting={true}
        filters={filtersSettings}
        dropdownMenu={['filters']}
        contextMenu={true}
        emptyDataState={true}
        notification={true}
        colHeaders={['Order #', 'Customer', 'Status', 'Total', 'Created']}
        columns={[
          { data: 'orderNumber', type: 'text' },
          { data: 'customer',    type: 'text' },
          { data: 'status',      type: 'text' },
          { data: 'total',       type: 'numeric', numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 } },
          { data: 'createdAt',   type: 'date', dateFormat: { year: 'numeric', month: '2-digit', day: '2-digit' }, readOnly: true },
        ]}
        rowHeaders={true}
        height="auto"
      />
    </div>
  );
};

export default ExampleComponent;
