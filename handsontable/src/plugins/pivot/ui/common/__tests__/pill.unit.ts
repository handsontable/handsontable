import { createPill, setPillRemoving } from '../pill';
import { countListeners, createTestPivotContext } from './testContext';

describe('createPill', () => {
  it('builds grip · label · remove, with no arrow', async() => {
    const pill = createPill(createTestPivotContext(), { text: 'Region', draggable: true, removable: true });

    expect(pill.root.className).toBe('ht-pivot-pill ht-pivot-pill--removable');
    expect([...pill.root.children]).toEqual([pill.label, pill.remove]);
    expect(pill.label.type).toBe('button');
    expect(pill.label.className).toBe('ht-pivot-pill__label');
    expect(pill.label.firstElementChild?.matches('.ht-icon-grip.ht-pivot-pill__grip[aria-hidden="true"]')).toBe(true);
    expect(pill.text.className).toBe('ht-pivot-pill__text');
    expect(pill.text.textContent).toBe('Region');
    expect(pill.label.textContent).toBe('Region');
    expect(pill.root.querySelector('.ht-icon-arrow-down')).toBeNull();
  });

  it('uses the chip close icon on the remove button, named after the pill', async() => {
    const { remove } = createPill(createTestPivotContext(), { text: 'Sum of Revenue', removable: true });

    expect(remove?.type).toBe('button');
    expect(remove?.classList.contains('ht-pivot-pill__remove')).toBe(true);
    expect(remove?.classList.contains('ht-button--ghost')).toBe(true);
    expect(remove?.getAttribute('aria-label')).toBe('Remove Sum of Revenue');
    expect(remove?.querySelector('.ht-icon-chip-close[aria-hidden="true"]')).not.toBeNull();
    expect(remove?.textContent).toBe('');
  });

  it('leaves out the grip and the remove button when asked', async() => {
    const pill = createPill(createTestPivotContext(), { text: 'Region: 2 of 5' });

    expect(pill.remove).toBeNull();
    expect(pill.root.className).toBe('ht-pivot-pill');
    expect(pill.root.querySelector('.ht-icon-grip')).toBeNull();
    expect(pill.root.querySelector('.ht-icon-chip-close')).toBeNull();
    expect([...pill.root.children]).toEqual([pill.label]);
  });

  it('marks and unmarks the "will be removed" state, with the remove icon ready beside the grip', async() => {
    const { root, label } = createPill(createTestPivotContext(), { text: 'Region', draggable: true, removable: true });

    expect(label.querySelector('.ht-icon-chip-close.ht-pivot-pill__removing-icon[aria-hidden="true"]')).not.toBeNull();

    setPillRemoving(root, true);
    expect(root.hasAttribute('data-ht-pivot-removing')).toBe(true);
    setPillRemoving(root, false);
    expect(root.hasAttribute('data-ht-pivot-removing')).toBe(false);
  });

  it('removes its element on destroy()', async() => {
    const ctx = createTestPivotContext();
    const pill = createPill(ctx, { text: 'Region', removable: true });

    document.body.appendChild(pill.root);
    pill.destroy();

    expect(pill.root.isConnected).toBe(false);
    expect(countListeners(ctx.eventManager, pill.remove as HTMLButtonElement)).toBe(0);
  });
});
