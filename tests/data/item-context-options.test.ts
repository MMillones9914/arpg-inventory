import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDnd5eItemContextOptions } from '../../src/data/item-context-options';

const globals: any = globalThis;

afterEach(() => {
  delete globals.dnd5e;
});

describe('dnd5e item context options', () => {
  it('uses the real dnd5e inventory options for the clicked item', () => {
    let host: any;
    const option = { label: 'DND5E.ItemView', icon: 'fa-solid fa-eye', onClick: vi.fn() };
    class MockInventory {
      _getContextOptions(item: any, target: any) {
        host = this;
        expect(item.id).toBe('i1');
        expect(target.dataset.itemId).toBe('i1');
        return [option];
      }
    }
    globals.dnd5e = { applications: { components: { InventoryElement: MockInventory } } };

    const item = { id: 'i1' };
    const target = { dataset: { itemId: 'i1' } };
    const sheet = { _openDocumentSheet: vi.fn(), expandedSections: new Map() };
    const actor = { sheet };

    const options = buildDnd5eItemContextOptions(actor, item, target);
    expect(options).toEqual([option]);
    expect(host.actor).toBe(actor);
    expect(host.app).toBe(sheet);
  });

  it('falls back to a sheet-less host without failing', () => {
    class MockInventory {
      _getContextOptions() {
        expect((this as any).app.expandedSections).toBeInstanceOf(Map);
        return [{ label: 'DND5E.ContextMenuActionEquip' }];
      }
    }
    globals.dnd5e = { applications: { components: { InventoryElement: MockInventory } } };
    expect(buildDnd5eItemContextOptions({}, {}, {})).toHaveLength(1);
  });

  it('shadows dnd5e getter-only actor/app accessors', () => {
    class GetterInventory {
      get actor() { throw new Error('getter-only actor'); }
      get app() { throw new Error('getter-only app'); }
      _getContextOptions() {
        expect((this as any).actor.id).toBe('a1');
        expect((this as any).app.expandedSections).toBeInstanceOf(Map);
        return [{ label: 'DND5E.ItemView' }];
      }
    }
    globals.dnd5e = { applications: { components: { InventoryElement: GetterInventory } } };
    const actor = { id: 'a1' };
    expect(buildDnd5eItemContextOptions(actor, {}, {})).toEqual([{ label: 'DND5E.ItemView' }]);
  });

  it('returns null when dnd5e inventory is not available', () => {
    expect(buildDnd5eItemContextOptions({}, {}, {})).toBeNull();
  });
});
