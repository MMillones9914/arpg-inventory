import { describe, it, expect } from 'vitest';
import { sortZonePlacements, type SortableInventoryItem } from '../../src/engine/inventory-sorter';

function item(
  id: string,
  category: string,
  w: number,
  h: number,
  extra: Partial<SortableInventoryItem> = {}
): SortableInventoryItem {
  return {
    id,
    name: extra.name ?? id,
    category,
    rarity: extra.rarity ?? 'common',
    grid: { w, h, rotatable: extra.grid?.rotatable ?? true },
    stack: extra.stack,
    stackKey: extra.stackKey,
    preferredRotated: extra.preferredRotated
  };
}

function expectNoOverlap(placements: Record<string, any>, cols: number, rows: number) {
  const cells = new Map<string, string>();
  for (const [id, p] of Object.entries(placements)) {
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.x + p.w).toBeLessThanOrEqual(cols);
    expect(p.y + p.h).toBeLessThanOrEqual(rows);
    for (let y = p.y; y < p.y + p.h; y++) {
      for (let x = p.x; x < p.x + p.w; x++) {
        const key = `${x},${y}`;
        expect(cells.has(key)).toBe(false);
        cells.set(key, id);
      }
    }
  }
}

describe('inventory sorter', () => {
  it('packs every item inside the zone without overlaps', () => {
    const items = [
      item('sword', 'weapon', 2, 1, { name: 'Sword' }),
      item('armor', 'armor', 2, 3, { name: 'Armor' }),
      item('potion', 'consumable', 1, 1, { name: 'Potion', stack: { current: 5, max: 10 } }),
      item('arrows', 'ammo', 1, 2, { name: 'Arrows', stack: { current: 20, max: 20 } }),
      item('bag', 'container', 2, 2, { name: 'Bag' })
    ];
    const placements = sortZonePlacements(items, 10, 6);
    expect(placements).not.toBeNull();
    expect(Object.keys(placements!)).toHaveLength(items.length);
    expectNoOverlap(placements!, 10, 6);
  });

  it('keeps functional categories grouped before lower-priority loot', () => {
    const items = [
      item('loot', 'loot', 2, 2, { name: 'Gem' }),
      item('potion', 'consumable', 2, 2, { name: 'Potion' }),
      item('sword', 'weapon', 2, 2, { name: 'Sword' }),
      item('armor', 'armor', 2, 2, { name: 'Armor' })
    ];
    const placements = sortZonePlacements(items, 4, 4)!;
    const order = (id: string) => placements[id].y * 4 + placements[id].x;
    expect(order('sword')).toBeLessThan(order('armor'));
    expect(order('armor')).toBeLessThan(order('potion'));
    expect(order('potion')).toBeLessThan(order('loot'));
  });

  it('rotates an item when the alternate footprint is required', () => {
    const items = [item('long', 'weapon', 2, 3, { name: 'Long item' })];
    const placements = sortZonePlacements(items, 3, 2)!;
    expect(placements.long).toMatchObject({ x: 0, y: 0, w: 3, h: 2, rotated: true });
  });

  it('preserves stack metadata', () => {
    const items = [item('potion', 'consumable', 1, 1, {
      name: 'Potion',
      stack: { current: 7, max: 10 },
      stackKey: 'Potion'
    })];
    const placements = sortZonePlacements(items, 2, 2)!;
    expect(placements.potion.stack).toEqual({ current: 7, max: 10 });
    expect(placements.potion.stackKey).toBe('Potion');
  });

  it('returns null instead of dropping items when the zone is too small', () => {
    const items = [
      item('a', 'armor', 2, 2, { name: 'A' }),
      item('b', 'armor', 2, 2, { name: 'B' })
    ];
    expect(sortZonePlacements(items, 2, 2)).toBeNull();
  });

  it('returns an empty layout for an empty zone', () => {
    expect(sortZonePlacements([], 5, 5)).toEqual({});
  });
});
