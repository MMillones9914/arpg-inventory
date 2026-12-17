import { describe, expect, it } from 'vitest';
import { UNARMED_ITEM_ID, createEmptyInventory, normalizeWeaponSets } from '../../src/data/grid-model';
import { equippedWeaponHands, syncWeaponSetsFromEquipment } from '../../src/data/weapon-sets';

function weapon(id: string, props: string[] = []) {
  return {
    id,
    name: id,
    type: 'weapon',
    system: { equipped: true, properties: new Set(props) },
    getFlag: () => null
  };
}

function actorWith(items: any[]) {
  const actor: any = { items };
  actor.items.get = (id: string) => items.find((item: any) => item.id === id);
  return actor;
}

function inventoryWith(sets: any, active = 'I') {
  const inv: any = createEmptyInventory();
  inv.weaponSets = normalizeWeaponSets({ active, sets });
  return inv;
}

describe('weapon sets from dnd5e equipped state', () => {
  it('assigns equipped weapons to hands and keeps a lone weapon in its saved hand', () => {
    expect(equippedWeaponHands(actorWith([weapon('a')]), { mainhand: 'a', offhand: null }))
      .toEqual({ mainhand: 'a', offhand: null });
    expect(equippedWeaponHands(actorWith([weapon('b')]), { mainhand: null, offhand: 'b' }))
      .toEqual({ mainhand: null, offhand: 'b' });
    expect(equippedWeaponHands(actorWith([weapon('a'), weapon('b')])))
      .toEqual({ mainhand: 'a', offhand: 'b' });
  });

  it('stores a two-handed weapon once and fills a free offhand with a shield', () => {
    expect(equippedWeaponHands(actorWith([weapon('glaive', ['two'])])))
      .toEqual({ mainhand: 'glaive', offhand: null });
    const shield = { id: 'shield', name: 'Shield', type: 'shield', system: { equipped: true } };
    expect(equippedWeaponHands(actorWith([weapon('a'), shield])))
      .toEqual({ mainhand: 'a', offhand: 'shield' });
  });

  it('switches to the set that matches the externally equipped weapons', () => {
    const inv = inventoryWith({
      I: { mainhand: 'a', offhand: null },
      II: { mainhand: 'b', offhand: 'c' }
    });
    const changed = syncWeaponSetsFromEquipment(actorWith([weapon('b'), weapon('c')]), inv);
    expect(changed).toBe(true);
    expect(inv.weaponSets.active).toBe('II');
    expect(inv.weaponSets.sets.II).toEqual({ mainhand: 'b', offhand: 'c' });
  });

  it('writes weapons saved in no set into the active set', () => {
    const inv = inventoryWith({
      I: { mainhand: 'a', offhand: null },
      II: { mainhand: 'x', offhand: null }
    });
    syncWeaponSetsFromEquipment(actorWith([weapon('z')]), inv);
    expect(inv.weaponSets.active).toBe('I');
    expect(inv.weaponSets.sets.I).toEqual({ mainhand: 'z', offhand: null });
    expect(inv.weaponSets.sets.II).toEqual({ mainhand: 'x', offhand: null });
  });

  it('does not leave an equipped weapon reserved in two sets', () => {
    const inv = inventoryWith({
      I: { mainhand: 'b', offhand: null },
      II: { mainhand: 'b', offhand: null }
    });
    syncWeaponSetsFromEquipment(actorWith([weapon('b')]), inv);
    expect(inv.weaponSets.active).toBe('I');
    expect(inv.weaponSets.sets.II.mainhand).toBeNull();
  });

  it('never stores a real weapon in the unarmed set', () => {
    const inv = inventoryWith({
      I: { mainhand: null, offhand: null },
      II: { mainhand: null, offhand: null },
      III: { mainhand: null, offhand: null }
    }, 'III');
    syncWeaponSetsFromEquipment(actorWith([weapon('a')]), inv);
    expect(inv.weaponSets.active).toBe('I');
    expect(inv.weaponSets.sets.I.mainhand).toBe('a');
    expect(inv.weaponSets.sets.III).toEqual({ mainhand: UNARMED_ITEM_ID, offhand: null });
  });

  it('does not treat a real unarmed strike item as a set I/II weapon', () => {
    const unarmed = {
      id: 'unarmed-item', name: 'Unarmed Strike', type: 'weapon',
      system: { equipped: true }, getFlag: () => null
    };
    expect(equippedWeaponHands(actorWith([unarmed]))).toEqual({ mainhand: null, offhand: null });
  });

  it('keeps saved loadouts when nothing is equipped', () => {
    const inv = inventoryWith({ I: { mainhand: null, offhand: null }, II: { mainhand: 'b', offhand: 'c' } }, 'II');
    expect(syncWeaponSetsFromEquipment(actorWith([]), inv)).toBe(false);
    expect(inv.weaponSets.active).toBe('II');
    expect(inv.weaponSets.sets.II).toEqual({ mainhand: 'b', offhand: 'c' });
  });
});
