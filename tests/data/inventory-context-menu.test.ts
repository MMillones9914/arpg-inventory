import { beforeAll, describe, expect, it, vi } from 'vitest';

const globals: any = globalThis;
let app: any;
let menuOptions: any;

class MockInventory {
  _getContextOptions(item: any, target: any) {
    expect(item.id).toBe('i1');
    expect((target as any).dataset.itemId).toBe('i1');
    return [
      { label: 'DND5E.ItemView', onClick: vi.fn() },
      { label: 'DND5E.ContextMenuActionEquip', onClick: vi.fn() }
    ];
  }
}

class MockContextMenu {
  constructor(container: any, selector: string, items: any[], options: any) {
    expect(container).toBe(globals.document.body);
    expect(selector).toMatch(/\[data-arpg-menu-root=\".+\"\] \[data-item-id\]/);
    expect(items).toEqual([]);
    menuOptions = options;
  }
}

beforeAll(async () => {
  globals.foundry = {
    applications: { api: { ApplicationV2: class {} }, ux: { ContextMenu: MockContextMenu } }
  };
  globals.dnd5e = {
    applications: { ContextMenu5e: MockContextMenu, components: { InventoryElement: MockInventory } }
  };
  globals.document = { body: { addEventListener: vi.fn() } };
  globals.ui = { context: { menuItems: [] }, notifications: { info: vi.fn() } };
  globals.Hooks = { callAll: vi.fn() };
  globals.game = { user: { isGM: false, id: 'u1' }, i18n: { localize: (key: string) => key } };

  const { InventoryApp } = await import('../../src/apps/inventory-app');
  const actor = { items: { get: (id: string) => id === 'i1' ? { id } : null } };
  app = new InventoryApp({ actor });
});

describe('inventory context menu', () => {
  it('fills the menu with dnd5e options when Foundry opens it', () => {
    app._buildContextMenu({});
    const target = { dataset: { itemId: 'i1' }, closest: () => ({ dataset: { itemId: 'i1' } }) };

    expect(() => menuOptions.onOpen(target)).not.toThrow();
    expect(globals.ui.context.menuItems.map((entry: any) => entry.label)).toEqual([
      'DND5E.ItemView', 'DND5E.ContextMenuActionEquip'
    ]);
    expect(globals.Hooks.callAll).toHaveBeenCalledWith(
      'dnd5e.getItemContextOptions', { id: 'i1' }, globals.ui.context.menuItems
    );
  });

  it('clears the stale context class when the menu closes', () => {
    app.contextMenu = null;
    app._buildContextMenu({});
    const remove = vi.fn();
    menuOptions.onClose({ classList: { remove } });
    expect(remove).toHaveBeenCalledWith('context');
  });
});
