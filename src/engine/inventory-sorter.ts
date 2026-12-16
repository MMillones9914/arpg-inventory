// Pure, low-memory inventory organizer. No Foundry globals.
//
// The packer is a deterministic "best-fit decreasing" pass over the existing
// occupancy grid: items are processed in a functional order (category, size,
// rarity, name) and each one goes to the first top-left position where it fits.
// It only tries the alternate orientation when that orientation is needed or
// produces an earlier position. No search tree is retained between items, so
// memory stays O(zone cells + items) and sorting is fast enough for a grid.

import { canPlace, createGridState, placeItem } from './grid-engine';

export interface SortableInventoryItem {
  id: string;
  name: string;
  category: string;
  rarity: string;
  grid: { w: number; h: number; rotatable: boolean };
  stack?: { current: number; max: number };
  stackKey?: string;
  preferredRotated?: boolean;
}

export interface SortedPlacement {
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  stackKey?: string;
  stack?: { current: number; max: number };
}

export type SortedPlacements = Record<string, SortedPlacement>;

const CATEGORY_ORDER = [
  'weapon',
  'shield',
  'armor',
  'equipment',
  'spellcastingfocus',
  'tool',
  'consumable',
  'ammo',
  'container',
  'backpack',
  'loot',
  'treasure'
];

const RARITY_ORDER = [
  'common',
  'uncommon',
  'rare',
  'veryrare',
  'very-rare',
  'legendary',
  'artifact',
  'varies'
];

function categoryRank(category: string): number {
  const key = String(category ?? '').toLocaleLowerCase();
  const index = CATEGORY_ORDER.indexOf(key);
  return index < 0 ? CATEGORY_ORDER.length : index;
}

function rarityRank(rarity: string): number {
  const key = String(rarity ?? 'common')
    .toLocaleLowerCase()
    .replace(/[\s_]+/g, '');
  const index = RARITY_ORDER.indexOf(key);
  return index < 0 ? -1 : index;
}

function area(item: SortableInventoryItem): number {
  return item.grid.w * item.grid.h;
}

function nameOrder(a: SortableInventoryItem, b: SortableInventoryItem): number {
  return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'es', {
    sensitivity: 'base',
    numeric: true
  });
}

/** Pack order that keeps similar gear together without sacrificing size order. */
function categoryFirst(a: SortableInventoryItem, b: SortableInventoryItem): number {
  return categoryRank(a.category) - categoryRank(b.category)
    || area(b) - area(a)
    || rarityRank(b.rarity) - rarityRank(a.rarity)
    || Math.max(b.grid.w, b.grid.h) - Math.max(a.grid.w, a.grid.h)
    || nameOrder(a, b);
}

/** Compact fallback used only when the functional order leaves objects out. */
function areaFirst(a: SortableInventoryItem, b: SortableInventoryItem): number {
  return area(b) - area(a)
    || Math.max(b.grid.w, b.grid.h) - Math.max(a.grid.w, a.grid.h)
    || categoryRank(a.category) - categoryRank(b.category)
    || rarityRank(b.rarity) - rarityRank(a.rarity)
    || nameOrder(a, b);
}

function heightFirst(a: SortableInventoryItem, b: SortableInventoryItem): number {
  return b.grid.h - a.grid.h
    || b.grid.w - a.grid.w
    || area(b) - area(a)
    || categoryRank(a.category) - categoryRank(b.category)
    || nameOrder(a, b);
}

function widthFirst(a: SortableInventoryItem, b: SortableInventoryItem): number {
  return b.grid.w - a.grid.w
    || b.grid.h - a.grid.h
    || area(b) - area(a)
    || categoryRank(a.category) - categoryRank(b.category)
    || nameOrder(a, b);
}

function orientations(item: SortableInventoryItem) {
  const normal = { rotated: false, w: item.grid.w, h: item.grid.h };
  if (!item.grid.rotatable || item.grid.w === item.grid.h) return [normal];
  const swapped = { rotated: true, w: item.grid.h, h: item.grid.w };
  return item.preferredRotated ? [swapped, normal] : [normal, swapped];
}

/**
 * Place one item at the earliest free position. Rotation is a tie-breaker at
 * the same anchor, not a cost that would push the item to a worse cell.
 */
function findSpot(state: any, item: SortableInventoryItem) {
  let best: { x: number; y: number; rotated: boolean } | null = null;
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      for (const orientation of orientations(item)) {
        const footprint = { w: orientation.w, h: orientation.h, rotatable: item.grid.rotatable };
        if (!canPlace(state, footprint, x, y, false)) continue;
        if (!best) {
          best = { x, y, rotated: orientation.rotated };
          continue;
        }
        const nextScore = y * state.cols + x;
        const bestScore = best.y * state.cols + best.x;
        if (nextScore < bestScore) best = { x, y, rotated: orientation.rotated };
      }
      // Once an item fits at this row's leftmost possible position there is no
      // reason to keep scanning lower rows for this item.
      if (best && best.y === y && best.x === x) break;
    }
    if (best && best.y === y) break;
  }
  return best;
}

function pack(items: SortableInventoryItem[], cols: number, rows: number, enabledCells?: number): SortedPlacements | null {
  let state = createGridState(cols, rows, enabledCells);
  for (const item of items) {
    const spot = findSpot(state, item);
    if (!spot) return null;
    const token = {
      id: item.id,
      grid: item.grid,
      stack: item.stack ?? { current: 1, max: 1 },
      stackKey: item.stackKey ?? item.name
    };
    const placed = placeItem(state, token, spot.x, spot.y, spot.rotated);
    if (!placed) return null;
    state = placed;
  }
  return state.placements;
}

/**
 * Re-pack all items of one zone. Returns null when the heuristic cannot fit
 * every item, so callers can abort without dropping or hiding anything.
 *
 * The first strategy preserves the logical category order. Compact fallbacks
 * are only attempted when that leaves an item out; the first complete layout
 * wins, keeping both speed and memory bounded.
 */
export function sortZonePlacements(
  items: SortableInventoryItem[],
  cols: number,
  rows: number,
  enabledCells?: number
): SortedPlacements | null {
  if (!items.length) return {};
  const source = items.filter((item) => item && item.id && item.grid);
  if (source.length !== items.length) return null;

  const strategies = [categoryFirst, areaFirst, heightFirst, widthFirst];
  for (const strategy of strategies) {
    const ordered = [...source].sort(strategy);
    const placements = pack(ordered, cols, rows);
    if (placements && Object.keys(placements).length === source.length) return placements;
  }
  return null;
}
