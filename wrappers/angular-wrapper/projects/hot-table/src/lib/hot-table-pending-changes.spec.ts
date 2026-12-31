import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChangeDetectionStrategy, Component, NgZone, ViewChild } from '@angular/core';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { HotTableModule } from './hot-table.module';
import { HotTableComponent } from './hot-table.component';
import { GridSettings } from './models/grid-settings';
import { TEST_LICENSE_KEY } from './test-helpers/license-key';

registerPlugin(PendingChanges);

/**
 * A host that binds the grid's `settings` and `data`, as an application does. The wrapper sends the settings
 * again, with `data`, whenever the `settings` input changes. `Eager`, so a field written by the test reaches
 * the bindings on the next `detectChanges()` (Angular 22 makes `OnPush` the default).
 */
@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [HotTableModule],
  template: '<hot-table [settings]="settings" [data]="rows"></hot-table>',
})
class PendingChangesHostComponent {
  @ViewChild(HotTableComponent) hotTable!: HotTableComponent;

  settings: GridSettings = { licenseKey: TEST_LICENSE_KEY, pendingChanges: true };

  rows: Array<Array<string | number>> = [['Desk lamp', 12], ['Monitor stand', 4]];
}

describe('HotTableComponent with pending changes', () => {
  let fixture: ComponentFixture<PendingChangesHostComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PendingChangesHostComponent],
    }).compileComponents();
  });

  /**
   * Renders the host with the given settings.
   *
   * @param settings The grid settings.
   * @returns The host, the instance and the plugin.
   */
  function render(settings: GridSettings) {
    fixture = TestBed.createComponent(PendingChangesHostComponent);
    fixture.componentInstance.settings = { licenseKey: TEST_LICENSE_KEY, ...settings };
    fixture.detectChanges();

    const hot = fixture.componentInstance.hotTable.hotInstance;

    return { host: fixture.componentInstance, hot, plugin: hot.getPlugin('pendingChanges') };
  }

  it('should keep the pending changes when the `settings` input changes and `data` stays the same array', () => {
    const { host, hot, plugin } = render({ pendingChanges: true });
    const rows = host.rows;
    const updateSettings = jest.spyOn(hot, 'updateSettings');

    hot.setDataAtCell(0, 0, 'Reading lamp');
    host.settings = { licenseKey: TEST_LICENSE_KEY, pendingChanges: { showPrevious: true } };
    fixture.detectChanges();

    expect(updateSettings).toHaveBeenCalled();
    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, oldValue: 'Desk lamp', newValue: 'Reading lamp' }),
    ]);
    expect(rows[0][0]).toBe('Desk lamp');
    expect(plugin.getSetting('showPrevious')).toBe(true);

    expect(plugin.commit()).toBe(true);
    expect(rows[0][0]).toBe('Reading lamp');
  });

  it('should drop the pending changes when the `data` input gets a new array', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { host, hot, plugin } = render({ pendingChanges: true });

    hot.setDataAtCell(0, 0, 'Reading lamp');
    host.rows = [['Desk lamp', 12], ['Monitor stand', 4]];
    fixture.detectChanges();

    // A new array is other data: the session ends, as `updateData()` with another array does in core.
    expect(plugin.hasChanges()).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('PendingChanges'));

    warn.mockRestore();
  });

  it('should run the plugin hooks of `settings` inside the Angular zone', () => {
    const zones: Record<string, boolean[]> = {};
    const record = (hookName: string) => () => {
      zones[hookName] = [...(zones[hookName] ?? []), NgZone.isInAngularZone()];
    };
    const { hot, plugin } = render({
      pendingChanges: true,
      afterStartChanges: record('afterStartChanges'),
      beforeCommitChanges: record('beforeCommitChanges'),
      afterCommitChanges: record('afterCommitChanges'),
      beforeDiscardChanges: record('beforeDiscardChanges'),
      afterDiscardChanges: record('afterDiscardChanges'),
    });

    // Called from outside the zone, as a grid event is.
    TestBed.inject(NgZone).runOutsideAngular(() => {
      hot.setDataAtCell(0, 0, 'Reading lamp');
      plugin.commit();
      hot.setDataAtCell(1, 0, 'Laptop stand');
      plugin.discard();
    });

    expect(zones).toEqual({
      afterStartChanges: [true, true],
      beforeCommitChanges: [true],
      afterCommitChanges: [true],
      beforeDiscardChanges: [true],
      afterDiscardChanges: [true],
    });
  });
});
