import { describe, it, expect } from 'vitest';
import {
  migrateInventory,
  normalizeActorInventory,
  defaultItemGrid,
  defaultItemStack,
  createEmptyInventory,
  normalizePlacement,
  normalizeCapacity,
  getInventoryZone,
  findItemLocation,
  removeItemFromInventory,
  zoneUsedCells,
  EQUIPMENT_SLOTS,
  WEAPON_SET_IDS,
  MAX_ITEM_DIMENSION,
  normalizeItemGrid,
  normalizeWeaponSets,
  captureWeaponSet,
  parseItemDimensions,
  itemDimensionsLabel
} from '../../src/data/grid-model';

describe('grid-model', () => {
  it('creates empty inventory with defaults, slots and containers', () => {
    const inv = createEmptyInventory({ defaultCols: 5, defaultRows: 4 });
    expect(inv.version).toBe(6);
    expect(inv.capacity.cols).toBe(10);
    expect(inv.capacity.rows).toBe(3);
    expect(inv.capacity.spaces).toBe(25);
    expect(inv.placements).toEqual({});
    expect(Object.keys(inv.equipment)).toEqual(EQUIPMENT_SLOTS.map((s) => s.id));
    expect(EQUIPMENT_SLOTS).toHaveLength(14);
    expect(EQUIPMENT_SLOTS.filter((s) => s.side === 'weapon').map((s) => s.id))
      .toEqual(['mainhand', 'offhand', 'ammo']);
    const ids = EQUIPMENT_SLOTS.map((s) => s.id);
    expect(ids).not.toContain('legs');
    expect(ids).not.toContain('ranged');
    expect(ids).toContain('wrist');
    expect(ids).toContain('waist');
    expect(inv.weaponSets).toEqual({
      active: 'I',
      sets: {
        I: { mainhand: null, offhand: null },
        II: { mainhand: null, offhand: null },
        III: { mainhand: null, offhand: null }
      }
    });
    expect(inv.containers).toHaveLength(2);
    expect(inv.containers[0].capacity.cols).toBe(5);
  });

  it('migrates v0 with items map', () => {
    const raw = { items: { a: { position: { x: 1, y: 2 } } } };
    const inv = migrateInventory(raw);
    expect(inv.version).toBe(6);
    expect(inv.placements.a).toEqual({ x: 1, y: 2 });
  });

  it('seeds weapon set I from the current hands when upgrading to v3+', () => {
    const raw = {
      version: 2,
      equipment: { mainhand: 'sword', offhand: 'dagger' },
      placements: {},
      containers: []
    };
    const inv = migrateInventory(raw);
    expect(inv.version).toBe(6);
    expect(inv.weaponSets.active).toBe('I');
    expect(inv.weaponSets.sets.I).toEqual({ mainhand: 'sword', offhand: 'dagger' });
    expect(inv.weaponSets.sets.II).toEqual({ mainhand: null, offhand: null });
    expect(inv.weaponSets.sets.III).toEqual({ mainhand: null, offhand: null });
  });

  it('normalizes loadouts and stores a two-handed weapon once', () => {
    const sets = normalizeWeaponSets({ active: 'IV', sets: { II: { mainhand: 'staff', offhand: 7 } } });
    expect(WEAPON_SET_IDS).toEqual(['I', 'II', 'III']);
    expect(sets.active).toBe('I');
    expect(sets.sets.I).toEqual({ mainhand: null, offhand: null });
    expect(sets.sets.II).toEqual({ mainhand: 'staff', offhand: null });
    expect(sets.sets.III).toEqual({ mainhand: null, offhand: null });
    const saved = normalizeWeaponSets({ active: 'III', sets: { III: { mainhand: 'unarmed-item' } } });
    expect(saved.active).toBe('III');
    expect(saved.sets.III).toEqual({ mainhand: 'unarmed-item', offhand: null });
    expect(captureWeaponSet({ mainhand: 'staff', offhand: 'staff' }))
      .toEqual({ mainhand: 'staff', offhand: null });
    expect(captureWeaponSet({ mainhand: 'sword', offhand: 'shield' }))
      .toEqual({ mainhand: 'sword', offhand: 'shield' });
  });

  it('keeps set III from newer saves and migrates only legacy v4 data', () => {
    const raw = {
      version: 6,
      equipment: {},
      placements: {},
      containers: [],
      weaponSets: {
        active: 'III',
        sets: {
          I: { mainhand: null, offhand: null },
          II: { mainhand: null, offhand: null },
          III: { mainhand: 'unarmed-item', offhand: null }
        }
      }
    };
    const inv = migrateInventory(raw);
    expect(inv.weaponSets.active).toBe('III');
    expect(inv.weaponSets.sets.III).toEqual({ mainhand: 'unarmed-item', offhand: null });
    expect(inv.placements['unarmed-item']).toBeUndefined();
  });

  it('returns weapons stored in old set III to main placements on migrate', () => {
    const raw = {
      version: 4,
      equipment: {},
      placements: {},
      containers: [],
      weaponSets: {
        active: 'III',
        sets: {
          I: { mainhand: 'a', offhand: null },
          II: { mainhand: null, offhand: null },
          III: { mainhand: 'b', offhand: 'c' }
        }
      }
    };
    const inv = migrateInventory(raw);
    expect(inv.version).toBe(6);
    expect(inv.weaponSets.active).toBe('I');
    expect(inv.weaponSets.sets.III).toEqual({ mainhand: null, offhand: null });
    expect(inv.placements.b).toBeNull();
    expect(inv.placements.c).toBeNull();
    expect(inv.placements.a).toBeUndefined();
  });

  it('normalizes placements to actor items and prunes stale ids everywhere', () => {
    const raw = {
      version: 2,
      capacity: { mode: 'manual', cols: 2, rows: 2, maxWeight: 10 },
      placements: { a: null, stale: null },
      equipment: { body: 'b', mainhand: 'gone' },
      weaponSets: {
        active: 'II',
        sets: {
          I: { mainhand: 'gone', offhand: 'a' },
          II: { mainhand: 'b', offhand: 'stale' }
        }
      },
      containers: [{
        id: 'bag', name: 'Bag', capacity: { cols: 3, rows: 2, maxWeight: 5 },
        placements: { stale: null }
      }]
    };
    const inv = normalizeActorInventory(raw, ['a', 'b']);
    expect(inv.placements.a).toBeNull();
    expect(inv.placements.stale).toBeUndefined();
    expect(inv.equipment.body).toBe('b');
    expect(inv.equipment.mainhand).toBeNull();
    expect(inv.weaponSets.active).toBe('II');
    expect(inv.weaponSets.sets.I).toEqual({ mainhand: null, offhand: 'a' });
    expect(inv.weaponSets.sets.II).toEqual({ mainhand: 'b', offhand: null });
    expect(inv.weaponSets.sets.III).toEqual({ mainhand: null, offhand: null });
    expect(inv.containers[0].placements.stale).toBeUndefined();
  });

  it('defaults item grid by type', () => {
    expect(defaultItemGrid('weapon')).toEqual({ w: 2, h: 1, rotatable: true });
    expect(defaultItemGrid('ammo')).toEqual({ w: 1, h: 2, rotatable: true });
    expect(defaultItemGrid('unknown')).toEqual({ w: 1, h: 1, rotatable: true });
  });

  it('defaults item stack', () => {
    expect(defaultItemStack('consumable', 3)).toEqual({ current: 3, max: 10 });
  });

  it('coerces string coordinates and clamps to grid bounds', () => {
    const p = normalizePlacement({ x: '3', y: '2', w: '2', h: '1' }, {}, 4, 3);
    expect(p).toMatchObject({ x: 2, y: 2, w: 2, h: 1 });
  });

  it('does not swap already-rotated dimensions again', () => {
    const p = normalizePlacement({ x: 0, y: 0, w: 1, h: 2, rotated: true }, { w: 2, h: 1 }, 10, 6);
    expect(p).toMatchObject({ w: 1, h: 2, rotated: true });
  });

  it('normalizes capacity values saved as strings', () => {
    // 250 lb / 4 = 62.5 => 63 spaces (exact, last row partial) -> 10 columns, 7 rows.
    expect(normalizeCapacity({ mode: 'strength', cols: '8', rows: '4', maxWeight: '250' }, {}, 10))
      .toEqual({ mode: 'strength', cols: 10, rows: 7, maxWeight: 250, spaces: 63 });
  });

  it('derives one cell per 4 lb of carry weight', () => {
    expect(normalizeCapacity({ mode: 'strength', maxWeight: 300 })).toMatchObject({
      cols: 10, rows: 8, maxWeight: 300, spaces: 75
    });
    expect(normalizeCapacity({ mode: 'manual', maxWeight: 40 })).toMatchObject({
      cols: 5, rows: 2, spaces: 10
    });
    expect(normalizeCapacity({ maxWeight: 0, cols: 4, rows: 3 })).toMatchObject({
      cols: 4, rows: 3, spaces: 12
    });
  });

  it('gives exact usable cells for fractional strength capacity (no full-row rounding)', () => {
    // 14 STR => 210 lb => 210/4 = 52.5 => 53 spaces; last row has 3 usable cells.
    expect(normalizeCapacity({ mode: 'strength', maxWeight: 210 }, {}, 10)).toEqual({
      mode: 'strength', cols: 10, rows: 6, maxWeight: 210, spaces: 53
    });
    // 180 lb => 45 spaces; last row has 5 usable cells (NOT 50).
    expect(normalizeCapacity({ mode: 'strength', maxWeight: 180 }, {}, 10)).toEqual({
      mode: 'strength', cols: 10, rows: 5, maxWeight: 180, spaces: 45
    });
  });

  it('finds and removes items from any zone', () => {
    const inv: any = createEmptyInventory();
    inv.placements.a = { x: 0, y: 0, w: 1, h: 1 };
    inv.containers[0].placements.b = { x: 1, y: 1, w: 1, h: 1 };
    inv.equipment.body = 'c';
    inv.weaponSets.sets.II.mainhand = 'd';

    expect(getInventoryZone(inv, 'backpack')).toBe(inv.containers[0]);
    expect(findItemLocation(inv, 'a')).toEqual({ kind: 'main', zoneId: 'main' });
    expect(findItemLocation(inv, 'b')).toEqual({ kind: 'container', zoneId: 'backpack' });
    expect(findItemLocation(inv, 'c')).toEqual({ kind: 'equipment', slot: 'body' });
    expect(findItemLocation(inv, 'd')).toEqual({ kind: 'weaponSet', set: 'II', slot: 'mainhand' });

    expect(removeItemFromInventory(inv, 'b')).toBe(true);
    expect(findItemLocation(inv, 'b')).toBeNull();
    expect(zoneUsedCells(inv.containers[0])).toBe(0);
    expect(removeItemFromInventory(inv, 'd')).toBe(true);
    expect(inv.weaponSets.sets.II.mainhand).toBeNull();

    inv.placements.a = null;
    expect(findItemLocation(inv, 'a')).toBeNull();
  });

  it('normalizes a fixed 6x6 trash zone and prunes stale trashed ids', () => {
    const inv = normalizeActorInventory({
      version: 6,
      capacity: { mode: 'manual', cols: 2, rows: 2, maxWeight: 10 },
      placements: {},
      equipment: {},
      containers: [],
      trash: {
        placements: {
          a: { x: 0, y: 0, w: 1, h: 1 },
          gone: { x: 1, y: 1, w: 1, h: 1 }
        }
      }
    }, ['a']);

    expect(getInventoryZone(inv, 'trash')).toBe(inv.trash);
    expect(inv.trash.capacity.cols).toBe(6);
    expect(inv.trash.capacity.rows).toBe(6);
    expect(inv.trash.placements.a).toBeTruthy();
    expect(inv.trash.placements.gone).toBeUndefined();
    expect(findItemLocation(inv, 'a')).toEqual({ kind: 'trash', zoneId: 'trash' });
    expect(removeItemFromInventory(inv, 'a')).toBe(true);
    expect(findItemLocation(inv, 'a')).toBeNull();
  });

  it('parses the WxH dimensions field', () => {
    expect(parseItemDimensions('2x4')).toEqual({ w: 2, h: 4 });
    expect(parseItemDimensions(' 3 × 1 ')).toEqual({ w: 3, h: 1 });
    expect(parseItemDimensions('1,5')).toEqual({ w: 1, h: 5 });
    expect(parseItemDimensions('llave')).toBeNull();
    expect(parseItemDimensions('0x2')).toBeNull();
    expect(parseItemDimensions('11x2')).toBeNull();
    expect(parseItemDimensions('2x0')).toBeNull();
    expect(parseItemDimensions('2x11')).toBeNull();
    expect(MAX_ITEM_DIMENSION).toBe(10);
  });

  it('normalizes saved grids and formats them back as WxH', () => {
    expect(normalizeItemGrid({ w: 2, h: 4 }, { w: 1, h: 1 })).toEqual({ w: 2, h: 4, rotatable: true });
    expect(normalizeItemGrid({ w: 20, h: -3, rotatable: false }, { w: 1, h: 1 }))
      .toEqual({ w: 10, h: 1, rotatable: false });
    expect(itemDimensionsLabel({ w: 2, h: 4 })).toBe('2x4');
    expect(itemDimensionsLabel(null)).toBe('1x1');
  });
});
