import { describe, it, expect, vi } from 'vitest';

vi.mock('../../src/apps/inventory-app', () => ({
  InventoryApp: class InventoryApp {}
}));

vi.mock('../../src/input/keybindings', () => ({
  openInventory: vi.fn(),
  closeInventory: vi.fn(),
  toggleInventory: vi.fn()
}));

vi.mock('../../src/data/inventory-service', () => ({
  getActorInventory: vi.fn(() => ({ version: 5 })),
  setActorInventory: vi.fn(async () => ({ applied: true })),
  getItemGrid: vi.fn(() => ({ w: 1, h: 1, rotatable: true })),
  setItemGrid: vi.fn(async () => true),
  getItemStack: vi.fn(() => ({ current: 1, max: 1 })),
  getItemProperties: vi.fn(() => ({ grid: { w: 1, h: 1, rotatable: true }, stack: { current: 1, max: 1 }, stackable: false })),
  setItemProperties: vi.fn(async () => true)
}));

vi.mock('../../src/data/permissions', () => ({
  canEditInventory: vi.fn(() => true),
  canViewInventory: vi.fn(() => true)
}));

import { createApi, registerApi } from '../../src/api';

describe('public API', () => {
  it('creates API surface', () => {
    const api = createApi('1.2.3');
    expect(api.MODULE_ID).toBe('arpg-inventory');
    expect(api.version).toBe('1.2.3');
    expect(typeof api.openInventory).toBe('function');
    expect(typeof api.getActorInventory).toBe('function');
    expect(typeof api.getItemProperties).toBe('function');
    expect(typeof api.InventoryApp).toBe('function');
  });

  it('registers API on module, global and hook', () => {
    const callAll = vi.fn();
    const mod: any = {};
    (globalThis as any).Hooks = { callAll };
    (globalThis as any).game = { modules: { get: (id: string) => id === 'arpg-inventory' ? mod : null } };
    const api = registerApi('0.10.0');
    expect(mod.api).toBe(api);
    expect((globalThis as any).arpgInventory).toBe(api);
    expect(callAll).toHaveBeenCalledWith('arpgInventory.ready', api);
  });
});
