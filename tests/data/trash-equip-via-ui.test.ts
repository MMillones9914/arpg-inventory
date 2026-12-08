import { describe, it, expect, beforeEach } from 'vitest';
import { getActorInventory, setActorInventory, getItemGrid, getItemStack } from '../../src/data/inventory-service';
import { createGridState, placeOrStack } from '../../src/engine/grid-engine';
import { removeItemFromInventory, getInventoryZone, findItemLocation } from '../../src/data/grid-model';

function makeActor() {
  const items: any[] = [
    { id: 'sword', name: 'Sword', type: 'weapon', img: 'sword.png', system: { quantity: 1, equipped: true, container: null }, getFlag: () => null }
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

describe('trash equipped via ui weapon set', () => {
  beforeEach(() => {
    (globalThis as any).game = { user: { id: 'u1', isGM: true }, settings: { get: (_m: string, k: string) => ({ defaultCols:10,defaultRows:6,defaultMaxWeight:100,maxContainers:5,defaultCapacityMode:'manual' } as any)[k] } };
  });

  it('weapon equipped via UI (has weaponSet ref) can be moved to trash', async () => {
    const actor = makeActor();
    let inv = getActorInventory(actor);
    // simulate UI equip: weaponSets + equipment both set
    inv.weaponSets.sets.I.mainhand = 'sword';
    inv.equipment.mainhand = 'sword';
    await setActorInventory(actor, inv, { force: true });

    // confirm normalize keeps it
    inv = getActorInventory(actor);
    expect(inv.weaponSets.sets.I.mainhand).toBe('sword');
    expect(inv.equipment.mainhand).toBe('sword');

    // now move to trash while Foundry equipped is still true (stale)
    removeItemFromInventory(inv, 'sword');
    const trash = getInventoryZone(inv, 'trash');
    const item = actor.items.get('sword');
    const token = { id: 'sword', grid: getItemGrid(item), stack: getItemStack(item), stackKey: item.name };
    const res = placeOrStack(createGridState(trash.capacity.cols, trash.capacity.rows), token, 0, 0, false);
    trash.placements = res!.state.placements;
    await setActorInventory(actor, inv, { force: true });

    const inv2 = getActorInventory(actor);
    expect(findItemLocation(inv2, 'sword')).toEqual({ kind: 'trash', zoneId: 'trash' });
  });
});
