import { describe, it, expect, beforeEach } from 'vitest';
import { getActorInventory, setActorInventory, getItemGrid, getItemStack } from '../../src/data/inventory-service';
import { createGridState, placeOrStack, removeItem } from '../../src/engine/grid-engine';
import { removeItemFromInventory, getInventoryZone, findItemLocation } from '../../src/data/grid-model';

function makeActor(items: any[]) {
  const actor: any = {
    id: 'a1', isOwner: true,
    items,
    getFlag: (_m: string, k: string) => actor._flags[k],
    setFlag: async (_m: string, k: string, v: any) => { actor._flags[k] = structuredClone(v); },
    updateEmbeddedDocuments: async (_type: string, updates: any[]) => {
      for (const u of updates) {
        const it = items.find((i: any) => i.id === u._id);
        if (!it) continue;
        for (const [k, v] of Object.entries(u)) {
          if (k === '_id') continue;
          // simple dotted set for system.*
          const parts = k.split('.');
          let obj = it;
          for (let i = 0; i < parts.length - 1; i++) { obj[parts[i]] = obj[parts[i]] ?? {}; obj = obj[parts[i]]; }
          obj[parts[parts.length - 1]] = v;
        }
      }
    },
    deleteEmbeddedDocuments: async () => [],
    _flags: {} as any
  };
  actor.items.get = (id: string) => items.find((i: any) => i.id === id);
  return actor;
}

const settings = { defaultCols:10,defaultRows:6,defaultMaxWeight:100,maxContainers:5,defaultCapacityMode:'manual' };

describe('real flow to trash', () => {
  beforeEach(() => {
    (globalThis as any).game = { user: { id: 'u1', isGM: true }, settings: { get: (_m: string, k: string) => (settings as any)[k] } };
  });

  it('moves plain main-grid item to trash (simulating full app flow)', async () => {
    const items: any[] = [
      { id: 'potion', name: 'Potion', type: 'consumable', img: 'p.png', system: { quantity: 1, equipped: false, container: null }, getFlag: () => null }
    ];
    const actor = makeActor(items);
    // place in main
    let inv = getActorInventory(actor);
    inv.placements['potion'] = { x: 0, y: 0, w: 1, h: 1, rotated: false, stack: { current: 1, max: 1 } };
    await setActorInventory(actor, inv, { force: true });

    // simulate _placeDraggedInZoneNow to trash
    inv = getActorInventory(actor);
    const zone = getInventoryZone(inv, 'trash');
    const item = actor.items.get('potion');
    const baseGrid = getItemGrid(item);
    const token = { id: 'potion', grid: baseGrid, stack: getItemStack(item), stackKey: item.name };
    const state = createGridState(zone.capacity.cols, zone.capacity.rows);
    const res = placeOrStack(state, token, 0, 0, false);
    expect(res).toBeTruthy();
    removeItemFromInventory(inv, 'potion');
    zone.placements = res!.state.placements;
    const saved = await setActorInventory(actor, inv, { force: false });
    expect(saved.applied).toBe(true);

    // app would then sync placement and flush
    // (simulate syncItemPlacement for trash)
    // then normalize/render
    const inv2 = getActorInventory(actor);
    expect(findItemLocation(inv2, 'potion')).toEqual({ kind: 'trash', zoneId: 'trash' });
  });

  it('moves equipped weapon to trash when weaponSets refs exist (real stale case)', async () => {
    const items: any[] = [
      { id: 'sword', name: 'Sword', type: 'weapon', img: 's.png', system: { quantity: 1, equipped: true, container: null }, getFlag: () => null }
    ];
    const actor = makeActor(items);
    let inv = getActorInventory(actor);
    // initial normalize puts it in equipment + weapon set
    await setActorInventory(actor, inv, { force: true });
    inv = getActorInventory(actor);
    // should be equipped
    const loc0 = findItemLocation(inv, 'sword');
    expect(['equipment','weaponSet']).toContain(loc0?.kind);

    // simulate drag to trash (full flow) - equipped still true in foundry
    inv = getActorInventory(actor);
    const zone = getInventoryZone(inv, 'trash');
    const item = actor.items.get('sword');
    const token = { id: 'sword', grid: getItemGrid(item), stack: getItemStack(item), stackKey: item.name };
    const res = placeOrStack(createGridState(zone.capacity.cols, zone.capacity.rows), token, 0, 0, false);
    removeItemFromInventory(inv, 'sword');
    zone.placements = res!.state.placements;
    await setActorInventory(actor, inv, { force: false });

    // normalize while equipped still true
    const inv2 = getActorInventory(actor);
    expect(findItemLocation(inv2, 'sword')).toEqual({ kind: 'trash', zoneId: 'trash' });
  });
});
