import { describe, expect, it } from 'vitest';
import { createEmptyInventory, normalizeWeaponSets } from '../../src/data/grid-model';
import { equippedWeaponHands, syncUnarmedSet, syncWeaponSetsFromEquipment } from '../../src/data/weapon-sets';

function weapon(id: string, props: string[] = []) {
  return {
    id,
    name: id,
    type: 'weapon',
    system: { equipped: true, properties: new Set(props) },
    getFlag: () => null
  };
}

function unarmed(id = 'unarmed-item') {
  return {
    id,
    name: 'Unarmed Strike',
    type: 'weapon',
    system: { equipped: true },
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

  it('puts the actor\'s real unarmed-strike item in set III only', () => {
    const inv = inventoryWith({
      I: { mainhand: 'unarmed-item', offhand: null },
      II: { mainhand: null, offhand: null },
      III: { mainhand: null, offhand: null }
    });
    expect(syncUnarmedSet(actorWith([unarmed()]), inv)).toBe(true);
    expect(inv.weaponSets.sets.III).toEqual({ mainhand: 'unarmed-item', offhand: null });
    expect(inv.weaponSets.sets.I.mainhand).toBeNull();
  });

  it('keeps the item already saved in set III instead of re-detecting another', () => {
    const other = unarmed('other-fist');
    const chosen = unarmed('chosen-fist');
    const inv = inventoryWith({
      I: { mainhand: null, offhand: null },
      II: { mainhand: null, offhand: null },
      III: { mainhand: 'chosen-fist', offhand: null }
    }, 'III');
    expect(syncUnarmedSet(actorWith([other, chosen]), inv)).toBe(false);
    expect(inv.weaponSets.sets.III.mainhand).toBe('chosen-fist');
  });

  it('does not treat a real unarmed strike item as a set I/II weapon', () => {
    expect(equippedWeaponHands(actorWith([unarmed()]))).toEqual({ mainhand: null, offhand: null });
    const inv = inventoryWith({
      I: { mainhand: null, offhand: null },
      II: { mainhand: null, offhand: null },
      III: { mainhand: null, offhand: null }
    }, 'III');
    syncWeaponSetsFromEquipment(actorWith([unarmed()]), inv);
    expect(inv.weaponSets.active).toBe('III');
    expect(inv.weaponSets.sets.III.mainhand).toBe('unarmed-item');
  });

  it('switches away from set III when a normal weapon is equipped', () => {
    const inv = inventoryWith({
      I: { mainhand: null, offhand: null },
      II: { mainhand: null, offhand: null },
      III: { mainhand: 'unarmed-item', offhand: null }
    }, 'III');
    syncWeaponSetsFromEquipment(actorWith([unarmed(), weapon('a')]), inv);
    expect(inv.weaponSets.active).toBe('I');
    expect(inv.weaponSets.sets.I.mainhand).toBe('a');
    expect(inv.weaponSets.sets.III).toEqual({ mainhand: 'unarmed-item', offhand: null });
  });

  it('keeps saved loadouts when nothing is equipped', () => {
    const inv = inventoryWith({ I: { mainhand: null, offhand: null }, II: { mainhand: 'b', offhand: 'c' } }, 'II');
    expect(syncWeaponSetsFromEquipment(actorWith([]), inv)).toBe(false);
    expect(inv.weaponSets.active).toBe('II');
    expect(inv.weaponSets.sets.II).toEqual({ mainhand: 'b', offhand: 'c' });
  });

  it('unequips the unarmed strike when a normal weapon is equipped', () => {
    const fist = unarmed();
    const sword = weapon('a');
    sword.system.equipped = true;
    fist.system.equipped = true; // leftover from set III
    const inv = inventoryWith({
      I: { mainhand: 'a', offhand: null },
      II: { mainhand: null, offhand: null },
      III: { mainhand: 'unarmed-item', offhand: null }
    }, 'III');

    const changed = syncWeaponSetsFromEquipment(actorWith([fist, sword]), inv);

    expect(changed).toBe(true);
    expect(fist.system.equipped).toBe(false);
    expect(inv.weaponSets.active).toBe('I');
    expect(inv.weaponSets.sets.I).toEqual({ mainhand: 'a', offhand: null });
    expect(inv.weaponSets.sets.III).toEqual({ mainhand: 'unarmed-item', offhand: null });
  });
});
