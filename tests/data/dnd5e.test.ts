import { describe, it, expect } from 'vitest';
import {
  strengthCapacity,
  dnd5eItemType,
  attunementState,
  usesLabel,
  weaponSummary,
  canEditInventory,
  equipmentSlotsForItem,
  equipmentSlotForItem,
  weaponHands,
  isTwoHandedWeapon,
  hasWeaponMastery,
  combineDamageText,
  equippedInfo,
  infoDescription,
  attackModeForItem,
  syncAttackMode
} from '../../src/data/dnd5e';
import { defaultItemGrid, defaultItemStackMax } from '../../src/data/grid-model';

describe('dnd5e helpers', () => {
  it('resolves strength capacity from encumbrance or STR score', () => {
    expect(strengthCapacity({ system: { attributes: { encumbrance: { max: 150 } } } })).toBe(150);
    expect(strengthCapacity({ system: { abilities: { str: { value: 14 } } } })).toBe(210);
    expect(strengthCapacity({})).toBeNull();
  });

  it('maps dnd5e types to inventory types', () => {
    expect(dnd5eItemType({ type: 'consumable', system: { type: { value: 'ammunition' } } })).toBe('ammo');
    expect(dnd5eItemType({ type: 'equipment', system: { type: { value: 'spellcastingFocus' } } })).toBe('spellcastingFocus');
    expect(dnd5eItemType({ type: 'armor' })).toBe('armor');
    expect(defaultItemGrid('armor')).toEqual({ w: 2, h: 3, rotatable: true });
    expect(defaultItemStackMax('ammo')).toBe(20);
  });

  it('maps equipped items to our equipment slots', () => {
    const weapon = { id: 'w', type: 'weapon', name: 'Longsword', system: { equipped: true } };
    expect(equipmentSlotsForItem(weapon)).toEqual(['mainhand', 'offhand']);
    expect(equipmentSlotForItem(weapon, {})).toBe('mainhand');
    expect(equipmentSlotForItem(weapon, { mainhand: 'other' })).toBe('offhand');
    expect(equipmentSlotsForItem({ ...weapon, system: { equipped: false } })).toEqual([]);

    const shield = { id: 's', type: 'equipment', name: 'Shield', system: { equipped: true, type: { value: 'shield' } } };
    expect(equipmentSlotsForItem(shield)).toEqual(['offhand', 'mainhand']);

    const armor = { id: 'a', type: 'equipment', name: 'Plate', system: { equipped: true, type: { value: 'heavy' } } };
    expect(equipmentSlotForItem(armor, {})).toBe('body');
  });

  it('detects two-handed and versatile weapons', () => {
    const glaive = {
      type: 'weapon', name: 'Glaive', system: { equipped: true, properties: new Set(['two', 'rch']) }
    };
    expect(weaponHands(glaive)).toBe('two');
    expect(isTwoHandedWeapon(glaive)).toBe(true);

    const longsword = {
      type: 'weapon', name: 'Longsword', system: { equipped: true, properties: new Set(['ver']) }
    };
    expect(weaponHands(longsword)).toBe('versatile');
    expect(isTwoHandedWeapon(longsword)).toBe(false);
    expect(isTwoHandedWeapon(longsword, true)).toBe(true);

    const dagger = { type: 'weapon', name: 'Dagger', system: { equipped: true, properties: new Set(['lgt']) } };
    expect(weaponHands(dagger)).toBe('one');
    expect(isTwoHandedWeapon(dagger)).toBe(false);
  });

  it('builds equipped info with damage, mastery and properties', () => {
    const weapon = {
      name: 'Glaive',
      type: 'weapon',
      system: {
        equipped: true,
        rarity: 'rare',
        mastery: 'graze',
        properties: new Set(['two', 'rch']),
        type: { baseItem: 'glaive' },
        activities: [{ id: 'atk', type: 'attack', attack: { bonus: '7' } }],
        range: { value: 10, units: 'ft' },
        damage: { base: { formula: '1d10', bonus: '', types: new Set(['slashing']) } }
      }
    };
    const actor = {
      system: {
        traits: { weaponProf: { mastery: { value: new Set(['glaive']) } } },
        abilities: { str: { mod: 3 }, dex: { mod: 2 } },
        rolls: { damage: { mwak: { bonus: '+1' } } }
      }
    };
    const info = equippedInfo(weapon, actor);
    expect(info?.damage).toBe('1d10');
    expect(info?.damageModifiers).toBe('+3 +1');
    expect(info?.damageTypes).toEqual(['slashing']);
    expect(info).not.toHaveProperty('attack');
    expect(info?.range).toBe('10 ft');
    expect(info?.rarity).toBe('rare');
    expect(info?.mastery).toBe('graze');
    expect(info?.hasMastery).toBe(true);
    expect(info?.properties).toEqual(['two', 'rch']);
    expect(info).not.toHaveProperty('uses');
    expect(info).not.toHaveProperty('hands');

    const shield = {
      name: 'Shield', type: 'equipment',
      system: { equipped: true, armor: { value: 2 }, properties: new Set(['shl']) }
    };
    expect(equippedInfo(shield, actor)).not.toHaveProperty('ac');
    expect(equippedInfo(shield, actor)?.damage).toBeNull();
    expect(hasWeaponMastery(weapon, {})).toBe(false);
  });

  it('reads thrown distance separately from normal reach', () => {
    const dart = {
      name: 'Dart',
      type: 'weapon',
      system: {
        properties: new Set(['thr', 'lgt']),
        range: { value: 20, long: 60, reach: 5, units: 'ft' },
        damage: { base: { formula: '1d4', types: new Set(['piercing']) } }
      }
    };
    const info = equippedInfo(dart, {});
    expect(info?.range).toBe('5 ft');
    expect(info?.throwRange).toBe('20/60 ft');
    expect(info?.properties).toEqual(['thr', 'lgt']);

    const bow = {
      name: 'Shortbow',
      type: 'weapon',
      system: {
        properties: new Set([]),
        range: { value: 80, long: 320, units: 'ft' }
      }
    };
    expect(equippedInfo(bow, {})?.range).toBe('80/320 ft');
    expect(equippedInfo(bow, {})?.throwRange).toBeNull();
  });

  it('uses the actor ability modifier that matches the weapon', () => {
    const actor = { system: { abilities: { str: { mod: 1 }, dex: { mod: 4 } } } };
    const finesse = {
      type: 'weapon',
      system: { type: { value: 'simpleM' }, properties: new Set(['fin']) }
    };
    const bow = {
      type: 'weapon',
      system: { type: { value: 'simpleR' }, properties: new Set([]) }
    };
    expect(equippedInfo(finesse, actor)?.damageModifiers).toBe('+4');
    expect(equippedInfo(bow, actor)?.damageModifiers).toBe('+4');
  });

  it('resolves @mod and @prof damage tokens for the info panel', () => {
    const actor = {
      system: {
        abilities: { str: { mod: 3 }, dex: { mod: 1 } },
        attributes: { prof: 2 }
      }
    };
    const weapon = {
      name: 'Magic Sword',
      type: 'weapon',
      system: {
        properties: new Set([]),
        damage: { base: { formula: '1d8 + @mod + @prof', bonus: '', types: new Set(['slashing']) } }
      }
    };
    const info = equippedInfo(weapon, actor);
    expect(info?.damage).toBe('1d8 + 3 + 2');
    // @mod was already in the formula, so it must not be appended twice.
    expect(info?.damageModifiers).toBeNull();
  });

  it('resolves the monk martial arts die to a real formula', () => {
    const actor = {
      system: {
        abilities: { dex: { mod: 3 }, str: { mod: 1 } },
        // Real dnd5e v14 stores the scale die as {faces, number, modifiers}.
        scale: { monk: { die: { number: null, faces: 6, modifiers: [] } } }
      }
    };
    const fist = {
      name: 'Unarmed Strike',
      type: 'weapon',
      system: {
        properties: new Set(['fin']),
        damage: { base: { formula: '1@scale.monk.die + @mod', bonus: '', types: new Set(['bludgeoning']) } }
      }
    };
    const info = equippedInfo(fist, actor);
    expect(info?.damage).toBe('1d6 + 3');
    // @mod was already in the formula, so it must not be appended twice.
    expect(info?.damageModifiers).toBeNull();
  });

  it('drops the normal 1 + @mod damage when martial arts replaces it', () => {
    const actor = {
      system: {
        abilities: { dex: { mod: 3 }, str: { mod: 1 } },
        scale: { monk: { die: { number: null, faces: 6, modifiers: [] } } }
      }
    };
    const fist = {
      name: 'Unarmed Strike',
      type: 'weapon',
      system: {
        properties: new Set(['fin']),
        damage: {
          base: { formula: '1@scale.monk.die + @mod', bonus: '1 + @mod', types: new Set(['bludgeoning']) }
        }
      }
    };
    const info = equippedInfo(fist, actor);
    expect(info?.damage).toBe('1d6 + 3');
    expect(info?.damage).not.toMatch(/@/);
    expect(info?.damageModifiers).toBeNull();
  });

  it('resolves the formula before appending a damage bonus', () => {
    const actor = { system: { abilities: { str: { mod: 3 } } } };
    const weapon = {
      type: 'weapon',
      system: { damage: { base: { formula: '1d8 + @mod', bonus: '1', types: new Set(['slashing']) } } }
    };
    expect(equippedInfo(weapon, actor)?.damage).toBe('1d8 + 3 + 1');
  });

  it('reads custom dnd5e damage formulas and translates every roll token', () => {
    const actor = {
      system: {
        abilities: { dex: { mod: 3 }, str: { mod: 1 } },
        attributes: { prof: 2 },
        scale: { monk: { die: { formula: 'd6', faces: 6, number: null } } }
      },
      getRollData: () => ({ mod: 3, prof: { term: '+2' }, level: 5 })
    };
    const fist = {
      name: 'Unarmed Strike',
      type: 'weapon',
      system: {
        properties: new Set(['fin']),
        damage: {
          base: {
            custom: { enabled: true, formula: '1@scale.monk.die + @mod + @prof' },
            bonus: '',
            types: new Set(['bludgeoning'])
          }
        }
      }
    };
    const info = equippedInfo(fist, actor);
    expect(info?.damage).toBe('1d6 + 3 + 2');
    expect(info?.damage).not.toMatch(/@/);
    expect(info?.damageModifiers).toBeNull();
  });

  it('resolves arbitrary stat tokens from the actor roll data', () => {
    const actor = {
      system: { abilities: { str: { mod: 3 } } },
      getRollData: () => ({
        mod: 3,
        abilities: { str: { mod: 3 } },
        attributes: { prof: 2 },
        level: 7
      })
    };
    const weapon = {
      type: 'weapon',
      system: {
        properties: new Set([]),
        damage: {
          base: { formula: '1d8 + @mod + @prof + @level + @abilities.str.mod', bonus: '' }
        }
      }
    };
    const info = equippedInfo(weapon, actor);
    expect(info?.damage).toBe('1d8 + 3 + 2 + 7 + 3');
    expect(info?.damage).not.toMatch(/@/);
    expect(info?.damageModifiers).toBeNull();
  });

  it('never leaves a raw @token in the displayed damage', () => {
    const weapon = {
      type: 'weapon',
      system: { damage: { base: { formula: '1d4 + @custom.stat', bonus: '' } } }
    };
    const info = equippedInfo(weapon, {});
    expect(info?.damage).toBe('1d4 + 0');
    expect(info?.damage).not.toMatch(/@/);
  });

  it('removes duplicated damage information when showing modifiers', () => {
    expect(combineDamageText('1 + 3', '1 + 3')).toBe('1 + 3');
    expect(combineDamageText('1 + 3', '+ 1 + 3')).toBe('1 + 3');
    expect(combineDamageText('1 + 3 1 + 3', null)).toBe('1 + 3');
    expect(combineDamageText('1d6 + 3', '+3')).toBe('1d6 + 3');
    expect(combineDamageText('1d8 + 3', '+1')).toBe('1d8 + 3 + 1');
  });

  it('maps holding mode to the dnd5e attack mode used by rolls', async () => {
    const versatile = { type: 'weapon', system: { properties: new Set(['ver']) } };
    const glaive = { type: 'weapon', system: { properties: new Set(['two']) } };
    const dagger = { type: 'weapon', system: { properties: new Set(['fin']) } };
    expect(attackModeForItem(versatile, false)).toBe('oneHanded');
    expect(attackModeForItem(versatile, true)).toBe('twoHanded');
    expect(attackModeForItem(glaive, false)).toBe('twoHanded');
    expect(attackModeForItem(dagger, true)).toBe('oneHanded');
    expect(attackModeForItem({ type: 'consumable' }, true)).toBeNull();

    const flags: string[] = [];
    const item = {
      ...versatile,
      setFlag: async (scope: string, key: string, value: string) => {
        flags.push(`${scope}.${key}=${value}`);
      },
      system: {
        ...versatile.system,
        activities: [
          { id: 'atk1', type: 'attack' },
          { id: 'dmg1', type: 'damage' }
        ]
      }
    };
    await syncAttackMode(item, true);
    expect(flags).toEqual(['dnd5e.last.atk1.attackMode=twoHanded']);
  });

  it('exposes hover descriptions for properties, masteries and damage', () => {
    expect(infoDescription('property', 'two')).toContain('dos manos');
    expect(infoDescription('mastery', 'graze')).toContain('fallas');
    expect(infoDescription('damageType', 'slashing')).toContain('cortante');
    expect(infoDescription('versatileDamage', 'base')).toContain('versátil');
  });

  it('reads attunement and uses', () => {
    expect(attunementState({ system: { attunement: 2 } })).toBe('attuned');
    expect(attunementState({ system: { attunement: 1 } })).toBe('required');
    expect(attunementState({})).toBe('none');
    expect(usesLabel({ system: { uses: { value: 2, max: 3, per: 'day' } } })).toBe('2/3/day');
    expect(usesLabel({})).toBeNull();
  });

  it('builds a compact weapon summary', () => {
    const item = {
      name: 'Longsword',
      system: {
        rarity: 'rare',
        damage: { parts: [['1d8+3', 'slashing']] },
        attack: { bonus: 5 },
        properties: { versatile: true, twoHanded: false },
        range: { value: 5 },
        attunement: 0,
        uses: { value: 1, max: 1 }
      }
    };
    expect(weaponSummary(item)).toEqual({
      name: 'Longsword',
      rarity: 'rare',
      damage: '1d8+3',
      attack: '+5',
      properties: ['versatile'],
      range: '5',
      attunement: 'none',
      uses: '1/1'
    });
    expect(weaponSummary(null)).toBeNull();
  });

  it('re-exports the shared GM/owner permission rules', () => {
    expect(canEditInventory({ isGM: true })).toBe(true);
    expect(canEditInventory({ isGM: false }, { isOwner: true })).toBe(true);
    expect(canEditInventory({ isGM: false }, { isOwner: false })).toBe(false);
  });
});
