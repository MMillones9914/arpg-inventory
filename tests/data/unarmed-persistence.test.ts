import { describe, expect, it } from 'vitest';
import { getActorInventory } from '../../src/data/inventory-service';

function actorWith(items: any[], flag: any) {
  const actor: any = { getFlag: () => flag, items };
  actor.items.get = (id: string) => items.find((item: any) => item.id === id);
  return actor;
}

const fist = {
  id: 'fist', name: 'Unarmed Strike', type: 'weapon',
  system: { equipped: false }, getFlag: () => null
};
const sword = {
  id: 'sword', name: 'Longsword', type: 'weapon',
  system: { equipped: true }, getFlag: () => null
};

describe('unarmed item persistence', () => {
  it('keeps the chosen item even when another one also matches the name', () => {
    const otherFist = { ...fist, id: 'other-fist' };
    const flag: any = {
      version: 6,
      capacity: { mode: 'manual', maxWeight: 100, cols: 10, rows: 6 },
      placements: { fist: null, 'other-fist': null },
      equipment: { mainhand: 'sword' },
      containers: [],
      weaponSets: {
        active: 'I',
        sets: {
          I: { mainhand: 'sword', offhand: null },
          II: { mainhand: null, offhand: null },
          III: { mainhand: 'fist', offhand: null }
        }
      }
    };
    const inv: any = getActorInventory(actorWith([otherFist, fist, sword], flag));
    expect(inv.weaponSets.sets.III.mainhand).toBe('fist');
    expect(inv.placements.fist).toBeUndefined();
  });

  it('stays reserved in set III after switching to a normal set', () => {
    const flag: any = {
      version: 6,
      capacity: { mode: 'manual', maxWeight: 100, cols: 10, rows: 6 },
      placements: { fist: null },
      equipment: { mainhand: 'sword' },
      containers: [],
      weaponSets: {
        active: 'I',
        sets: {
          I: { mainhand: 'sword', offhand: null },
          II: { mainhand: null, offhand: null },
          III: { mainhand: 'fist', offhand: null }
        }
      }
    };
    const inv: any = getActorInventory(actorWith([fist, sword], flag));
    expect(inv.weaponSets.active).toBe('I');
    expect(inv.weaponSets.sets.III.mainhand).toBe('fist');
    expect(inv.placements.fist).toBeUndefined();
    expect(inv.equipment.mainhand).toBe('sword');
  });
});
