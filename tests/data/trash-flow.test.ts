import { describe, it, expect, beforeEach } from 'vitest';
import { getActorInventory, setActorInventory } from '../../src/data/inventory-service';
import { createGridState, placeOrStack, removeItem } from '../../src/engine/grid-engine';
import { removeItemFromInventory, getInventoryZone, findItemLocation } from '../../src/data/grid-model';
import { getItemGrid, getItemStack } from '../../src/data/inventory-service';

function makeActor(system: any = {}) {
  const items: any[] = [
    { id: 'sword', name: 'Sword', type: 'weapon', img: 'sword.png', system: { quantity: 1, equipped: false, container: null, ...system }, getFlag: () => null }
  ];
  const actor: any = {
    id: 'a1', isOwner: true,
    items,
    getFlag: (_m: string, k: string) => actor._flags[k],
    setFlag: async (_m: string, k: string, v: any) => { actor._flags[k] = structuredClone(v); },
    updateEmbeddedDocuments: async () => [],
    deleteEmbeddedDocuments: async () => [],
    _flags: {} as any
  };
  actor.items.get = (id: string) => items.find((i: any) => i.id === id);
  return actor;
}

describe('trash flow', () => {
  beforeEach(() => {
    (globalThis as any).game = { user: { id: 'u1', isGM: true }, settings: { get: (_m: string, k: string) => ({ defaultCols:10,defaultRows:6,defaultMaxWeight:100,maxContainers:5,defaultCapacityMode:'manual' } as any)[k] } };
  });

  it('moves equipped item to trash and keeps it there despite stale equipped flag', async () => {
    const actor = makeActor({ equipped: true });
    let inv = getActorInventory(actor);
    // sword is equipped in mainhand by enforceFoundryPlacement
    expect(findItemLocation(inv, 'sword')?.kind).toBe('equipment');

    // Simulate drag to trash: app removes from inv, places in trash, saves.
    // At save time, Foundry item.system.equipped is still true (async update pending).
    removeItemFromInventory(inv, 'sword');
    const trash = getInventoryZone(inv, 'trash');
    const item = actor.items.get('sword');
    const token = { id: 'sword', grid: getItemGrid(item), stack: getItemStack(item), stackKey: item.name };
    const res = placeOrStack(createGridState(trash.capacity.cols, trash.capacity.rows), token, 0, 0, false);
    trash.placements = res!.state.placements;
    await setActorInventory(actor, inv, { force: true });

    // Normalize again - should stay in trash even though equipped is still true
    const inv2 = getActorInventory(actor);
    expect(findItemLocation(inv2, 'sword')).toEqual({ kind: 'trash', zoneId: 'trash' });
  });

  it('returns item from trash to main', async () => {
    const actor = makeActor();
    let inv = getActorInventory(actor);
    const trash = getInventoryZone(inv, 'trash');
    trash.placements['sword'] = { x: 0, y: 0, w: 2, h: 1, rotated: false, stack: { current: 1, max: 1 } };
    await setActorInventory(actor, inv, { force: true });

    inv = getActorInventory(actor);
    removeItemFromInventory(inv, 'sword');
    inv.placements['sword'] = { x: 1, y: 1, w: 2, h: 1, rotated: false, stack: { current: 1, max: 1 } };
    await setActorInventory(actor, inv, { force: true });

    const inv2 = getActorInventory(actor);
    expect(findItemLocation(inv2, 'sword')).toEqual({ kind: 'main', zoneId: 'main' });
  });
});
