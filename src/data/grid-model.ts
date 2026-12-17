// Pure data model for the ARPG Inventory.
// No Foundry globals. Safe to unit-test.

import { MAX_GRID_COLS, spacesFromWeight, squareGrid } from './container-capacity';

export const INVENTORY_SCHEMA_VERSION = 6;

/** I/II hold real weapons; III is reserved for the unarmed strike. */
export const WEAPON_SET_IDS = ['I', 'II', 'III'] as const;
export type WeaponSetId = (typeof WEAPON_SET_IDS)[number];
export const UNARMED_SET_ID: WeaponSetId = 'III';

/** Virtual token shown in set III; no Item document is created for it. */
export const UNARMED_ITEM_ID = 'arpg-unarmed';
export const UNARMED_ICON = 'icons/skills/melee/unarmed-punch-fist.webp';

/** Every grid keeps the same width; only the number of rows changes. */
export const MAIN_GRID_COLS = MAX_GRID_COLS;

/** Temporary staging zone; items inside are deleted when purged/confirmed. */
export const TRASH_ZONE_ID = 'trash';
export const TRASH_ZONE_COLS = 6;
export const TRASH_ZONE_ROWS = 6;

// Virtual coin items live in the main grid only. Their IDs are `arpg-coin:<key>`.
export type CoinKey = 'pp' | 'gp' | 'ep' | 'sp' | 'cp';
export const COIN_KEYS: CoinKey[] = ['pp', 'gp', 'ep', 'sp', 'cp'];

const DEFAULT_CAPACITY = {
  mode: 'manual',
  cols: 10,
  rows: 6,
  maxWeight: 100
};

export const EQUIPMENT_SLOTS = [
  { id: 'head', label: 'Cabeza', side: 'left' },
  { id: 'neck', label: 'Cuello', side: 'left' },
  { id: 'shoulders', label: 'Hombreras', side: 'left' },
  { id: 'body', label: 'Cuerpo', side: 'left' },
  { id: 'back', label: 'Espalda', side: 'left' },
  { id: 'hands', label: 'Manos', side: 'left' },
  { id: 'wrist', label: 'Brazaletes', side: 'right' },
  { id: 'waist', label: 'Cinturón', side: 'right' },
  { id: 'feet', label: 'Zapatos', side: 'right' },
  { id: 'ring1', label: 'Anillo 1', side: 'right' },
  { id: 'ring2', label: 'Anillo 2', side: 'right' },
  { id: 'mainhand', label: 'Arma principal', side: 'weapon' },
  { id: 'offhand', label: 'Arma secundaria', side: 'weapon' },
  { id: 'ammo', label: 'Municiones', side: 'weapon' }
] as const;

export const DEFAULT_CONTAINERS = [
  { id: 'backpack', name: 'Backpack', capacity: { cols: 6, rows: 4, maxWeight: 40 } },
  { id: 'quiver', name: 'Quiver', capacity: { cols: 2, rows: 4, maxWeight: 10 } }
];

const ITEM_GRID_DEFAULTS: Record<string, { w: number; h: number }> = {
  weapon: { w: 2, h: 1 },
  equipment: { w: 2, h: 2 },
  armor: { w: 2, h: 3 },
  shield: { w: 2, h: 2 },
  consumable: { w: 1, h: 1 },
  tool: { w: 1, h: 2 },
  loot: { w: 1, h: 1 },
  treasure: { w: 1, h: 1 },
  ammo: { w: 1, h: 2 },
  container: { w: 2, h: 2 },
  backpack: { w: 2, h: 2 },
  spellcastingFocus: { w: 1, h: 1 },
  default: { w: 1, h: 1 }
};

const ITEM_STACK_MAX: Record<string, number> = {
  consumable: 10,
  ammo: 20,
  default: 1
};

function finiteNumber(value: any, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function positiveInt(value: any, fallback: number): number {
  const n = Math.floor(finiteNumber(value, fallback));
  return n > 0 ? n : fallback;
}

function clampInt(value: any, min: number, max: number): number {
  const n = Math.floor(finiteNumber(value, min));
  return Math.min(Math.max(n, min), max);
}

/** Fixed-width layout: only rows grow to fit the spaces. */
function gridForSpaces(spaces: number, fixedCols = 0) {
  if (fixedCols > 0) {
    const cols = Math.min(fixedCols, MAIN_GRID_COLS);
    return { cols, rows: Math.max(1, Math.ceil(spaces / cols)) };
  }
  const square = squareGrid(spaces);
  if (square.cols <= MAIN_GRID_COLS) return square;
  return {
    cols: MAIN_GRID_COLS,
    rows: Math.max(1, Math.ceil(spaces / MAIN_GRID_COLS))
  };
}

export function normalizeCapacity(raw: any = {}, settings: any = {}, fixedCols = 0) {
  const source = raw && typeof raw === 'object' ? raw : {};
  // The world setting is authoritative when present (there is no per-actor mode
  // toggle). This lets GMs switch manual/strength and have existing actors
  // follow the new policy instead of being stuck on the old saved mode.
  const configuredMode = settings.defaultCapacityMode;
  const mode = (configuredMode === 'strength' || configuredMode === 'manual')
    ? configuredMode
    : (source.mode ?? DEFAULT_CAPACITY.mode);
  const maxWeight = Math.max(0, finiteNumber(source.maxWeight ?? settings.defaultMaxWeight, DEFAULT_CAPACITY.maxWeight));
  const spaces = spacesFromWeight(maxWeight);
  // One cell per 4 lb: the declared carry weight always defines the grid.
  // Saved cols/rows are only a fallback when no weight was declared.
  const grid = spaces > 0
    ? gridForSpaces(spaces, fixedCols)
    : {
        cols: Math.min(MAIN_GRID_COLS, positiveInt(source.cols ?? settings.defaultCols, DEFAULT_CAPACITY.cols)),
        rows: positiveInt(source.rows ?? settings.defaultRows, DEFAULT_CAPACITY.rows)
      };
  return {
    mode: mode === 'strength' ? 'strength' : 'manual',
    cols: grid.cols,
    rows: grid.rows,
    maxWeight,
    spaces: spaces > 0 ? spaces : grid.cols * grid.rows
  };
}

/** Rebuild a capacity after the actor's carry weight changed. */
export function capacityFromWeight(maxWeight: number, fallback: any = {}) {
  return normalizeCapacity({
    mode: fallback.mode ?? 'strength',
    maxWeight,
    cols: fallback.cols,
    rows: fallback.rows
  }, {}, MAIN_GRID_COLS);
}

export function defaultCapacity(settings: any = {}) {
  return normalizeCapacity({}, settings, MAIN_GRID_COLS);
}

export function defaultItemGrid(itemType = 'default') {
  const size = ITEM_GRID_DEFAULTS[itemType] ?? ITEM_GRID_DEFAULTS.default;
  return { w: size.w, h: size.h, rotatable: true };
}

/** Items can never be wider or taller than the fixed 10-column grid. */
export const MAX_ITEM_DIMENSION = MAIN_GRID_COLS;

/** Normalize a saved or typed grid, keeping it inside the usable grid. */
export function normalizeItemGrid(raw: any, fallback: any = {}) {
  const clamp = (value: any, alt: any) => {
    const n = positiveInt(value, positiveInt(alt, 1));
    return Math.min(Math.max(n, 1), MAX_ITEM_DIMENSION);
  };
  return {
    w: clamp(raw?.w, fallback?.w),
    h: clamp(raw?.h, fallback?.h),
    rotatable: raw?.rotatable !== false
  };
}

/** Parse a single `WxH` field (also accepts `x`, `×` or `,`). */
export function parseItemDimensions(value: any): { w: number; h: number } | null {
  const text = String(value ?? '').trim().toLocaleLowerCase();
  const match = text.match(/^(\d{1,2})\s*(?:x|×|\*|,)\s*(\d{1,2})$/);
  if (!match) return null;
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (w < 1 || h < 1 || w > MAX_ITEM_DIMENSION || h > MAX_ITEM_DIMENSION) return null;
  return { w, h };
}

/** Current dimensions in the same `WxH` format used by the editor. */
export function itemDimensionsLabel(grid: any): string {
  const size = normalizeItemGrid(grid);
  return `${size.w}x${size.h}`;
}

export function defaultItemStackMax(itemType = 'default') {
  return ITEM_STACK_MAX[itemType] ?? ITEM_STACK_MAX.default;
}

export function defaultItemStack(itemType = 'default', quantity = 1) {
  return { current: Math.max(1, quantity || 1), max: defaultItemStackMax(itemType) };
}

/**
 * Normalize a saved placement. `w`/`h` are always the effective on-grid size
 * (already swapped when rotated), so this never swaps them again.
 */
export function normalizePlacement(
  placement: any,
  fallbackGrid: any = {},
  cols = Infinity,
  rows = Infinity
): any {
  if (!placement || typeof placement !== 'object') return null;
  const w = positiveInt(placement.w, positiveInt(fallbackGrid.w, 1));
  const h = positiveInt(placement.h, positiveInt(fallbackGrid.h, 1));
  const maxX = Number.isFinite(cols) ? Math.max(0, cols - w) : Infinity;
  const maxY = Number.isFinite(rows) ? Math.max(0, rows - h) : Infinity;
  const normalized: any = {
    ...placement,
    x: clampInt(placement.x, 0, maxX),
    y: clampInt(placement.y, 0, maxY),
    w,
    h,
    rotated: placement.rotated === true
  };
  const stack = placement.stack;
  if (stack && typeof stack === 'object') {
    const current = Math.max(1, Math.floor(finiteNumber(stack.current, 1)));
    const max = Math.max(1, Math.floor(finiteNumber(stack.max, 1)));
    normalized.stack = { current, max };
  }
  if (typeof placement.stackKey === 'string') normalized.stackKey = placement.stackKey;
  return normalized;
}

function normalizeContainer(raw: any, index: number, settings: any = {}) {
  const fallback = DEFAULT_CONTAINERS[index] ?? {
    id: `container-${index + 1}`,
    name: `Container ${index + 1}`,
    capacity: { cols: 6, rows: 4, maxWeight: 40 }
  };
  const source = raw && typeof raw === 'object' ? raw : {};
  const containerSettings = {
    ...settings,
    defaultCapacityMode: 'manual',
    defaultCols: fallback.capacity.cols,
    defaultRows: fallback.capacity.rows,
    defaultMaxWeight: fallback.capacity.maxWeight
  };
  return {
    id: typeof source.id === 'string' && source.id ? source.id : fallback.id,
    name: typeof source.name === 'string' && source.name ? source.name : fallback.name,
    capacity: normalizeCapacity(source.capacity, containerSettings),
    placements: source.placements && typeof source.placements === 'object' ? { ...source.placements } : {}
  };
}

function normalizeEquipment(raw: any) {
  const equipment: Record<string, string | null> = {};
  const source = raw && typeof raw === 'object' ? raw : {};
  for (const slot of EQUIPMENT_SLOTS) {
    const value = source[slot.id];
    equipment[slot.id] = typeof value === 'string' && value ? value : null;
  }
  return equipment;
}

function normalizeWeaponSet(raw: any) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const hand = (value: any) => typeof value === 'string' && value ? value : null;
  return { mainhand: hand(source.mainhand), offhand: hand(source.offhand) };
}

/** Normalize the saved I/II loadouts; the active set defaults to I. */
export function normalizeWeaponSets(raw: any = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const saved = source.sets && typeof source.sets === 'object' ? source.sets : {};
  const active = WEAPON_SET_IDS.includes(source.active) ? source.active : 'I';
  const sets = {} as Record<WeaponSetId, { mainhand: string | null; offhand: string | null }>;
  for (const setId of WEAPON_SET_IDS) sets[setId] = normalizeWeaponSet(saved[setId]);
  // The unarmed loadout always holds the same virtual strike, never a real item.
  sets[UNARMED_SET_ID] = { mainhand: UNARMED_ITEM_ID, offhand: null };
  return { active: active as WeaponSetId, sets };
}

/** Snapshot the current hands into a loadout; a two-handed weapon is stored once. */
export function captureWeaponSet(equipment: any = {}) {
  const mainhand = typeof equipment?.mainhand === 'string' && equipment.mainhand
    ? equipment.mainhand
    : null;
  const rawOffhand = typeof equipment?.offhand === 'string' && equipment.offhand
    ? equipment.offhand
    : null;
  return {
    mainhand,
    offhand: rawOffhand && rawOffhand !== mainhand ? rawOffhand : null
  };
}

export function createEmptyInventory(settings: any = {}) {
  return {
    version: INVENTORY_SCHEMA_VERSION,
    capacity: defaultCapacity(settings),
    placements: {},
    equipment: normalizeEquipment({}),
    weaponSets: normalizeWeaponSets(),
    containers: DEFAULT_CONTAINERS.map((c, i) => normalizeContainer(c, i, settings)),
    containerOrder: [],
    trash: {
      id: TRASH_ZONE_ID,
      name: 'Trash',
      capacity: normalizeCapacity({ cols: TRASH_ZONE_COLS, rows: TRASH_ZONE_ROWS, maxWeight: 0 }, { ...settings, defaultCols: TRASH_ZONE_COLS, defaultRows: TRASH_ZONE_ROWS, defaultMaxWeight: 0 }, TRASH_ZONE_COLS),
      placements: {}
    },
    revision: 0,
    updatedBy: null,
    updatedAt: null
  };
}

export function migrateInventory(raw: any, settings: any = {}) {
  if (!raw || typeof raw !== 'object') return createEmptyInventory(settings);

  const data: any = { ...raw };
  if (!Number.isInteger(data.version)) data.version = 0;

  // v0 -> v1: legacy "items" map -> placements.
  if (data.version < 1) {
    if (!data.placements || typeof data.placements !== 'object') data.placements = {};
    if (data.items && typeof data.items === 'object') {
      for (const [id, info] of Object.entries(data.items)) {
        if (!(id in data.placements)) {
          data.placements[id] = info && typeof info === 'object'
            ? ((info as any).position ?? null)
            : null;
        }
      }
      delete data.items;
    }
  }

  // v1 -> v2: equipment slots + container sub-grids.
  if (data.version < 2) {
    data.equipment = data.equipment ?? {};
    data.containers = data.containers ?? DEFAULT_CONTAINERS;
  }

  data.capacity = normalizeCapacity(data.capacity, settings, MAIN_GRID_COLS);
  if (!data.placements || typeof data.placements !== 'object') data.placements = {};
  data.equipment = normalizeEquipment(data.equipment);
  // v2 -> v3+: weapon loadouts. Existing hands become set I so upgrading
  // players keep their current weapons when they first switch sets.
  const hadWeaponSets = data.weaponSets && typeof data.weaponSets === 'object';
  const legacySets = hadWeaponSets && data.weaponSets?.sets && typeof data.weaponSets.sets === 'object'
    ? data.weaponSets.sets
    : {};
  data.weaponSets = normalizeWeaponSets(data.weaponSets);
  if (!hadWeaponSets) {
    data.weaponSets.sets.I = captureWeaponSet(data.equipment);
  } else {
    // Set III used to hold normal weapons. It is now unarmed-only: any old
    // weapon stored there returns to the main grid as an unplaced item.
    const setIII = legacySets.III && typeof legacySets.III === 'object' ? legacySets.III : {};
    const realSets = WEAPON_SET_IDS.filter((setId) => setId !== UNARMED_SET_ID);
    for (const slot of ['mainhand', 'offhand'] as const) {
      const id = typeof (setIII as any)[slot] === 'string' ? String((setIII as any)[slot]) : null;
      if (!id || id === UNARMED_ITEM_ID) continue;
      const inRealSet = realSets.some((setId) => {
        const set = data.weaponSets.sets[setId];
        return String(set.mainhand) === id || String(set.offhand) === id;
      });
      if (!inRealSet && !(id in data.placements)) data.placements[id] = null;
    }
    if (setIII.mainhand && setIII.mainhand !== UNARMED_ITEM_ID) {
      data.weaponSets.active = 'I';
    }
  }
  const savedContainers = Array.isArray(data.containers) ? data.containers : DEFAULT_CONTAINERS;
  data.containers = savedContainers.map((c: any, i: number) => normalizeContainer(c, i, settings));
  data.containerOrder = Array.isArray(data.containerOrder)
    ? data.containerOrder.map((id: any) => String(id))
    : [];
  const trashSrc = data.trash && typeof data.trash === 'object' ? data.trash : {};
  const trashCap = normalizeCapacity(
    { ...(trashSrc.capacity ?? {}), cols: TRASH_ZONE_COLS, rows: TRASH_ZONE_ROWS, maxWeight: 0 },
    { ...settings, defaultCols: TRASH_ZONE_COLS, defaultRows: TRASH_ZONE_ROWS, defaultMaxWeight: 0 },
    TRASH_ZONE_COLS
  );
  trashCap.cols = TRASH_ZONE_COLS;
  trashCap.rows = TRASH_ZONE_ROWS;
  data.trash = {
    id: TRASH_ZONE_ID,
    name: typeof trashSrc.name === 'string' && trashSrc.name ? trashSrc.name : 'Trash',
    capacity: trashCap,
    placements: trashSrc.placements && typeof trashSrc.placements === 'object' ? { ...trashSrc.placements } : {}
  };
  data.revision = Math.max(0, Math.floor(Number(data.revision) || 0));
  data.version = INVENTORY_SCHEMA_VERSION;
  return data;
}

export function normalizeActorInventory(raw: any, actorItemIds: any = [], settings: any = {}) {
  const inv = migrateInventory(raw, settings);
  const idSet = new Set<string>(actorItemIds.map((id: any) => String(id)));

  for (const id of idSet) {
    if (!(id in inv.placements)) inv.placements[id] = null;
  }
  for (const id of Object.keys(inv.placements)) {
    if (String(id).startsWith('arpg-coin:')) continue;
    if (!idSet.has(id)) delete inv.placements[id];
  }

  for (const container of inv.containers) {
    for (const id of Object.keys(container.placements)) {
      if (!idSet.has(id)) delete container.placements[id];
    }
  }
  for (const id of Object.keys(inv.trash?.placements ?? {})) {
    if (!idSet.has(id)) delete inv.trash.placements[id];
  }
  for (const slot of EQUIPMENT_SLOTS) {
    if (inv.equipment[slot.id] && !idSet.has(inv.equipment[slot.id])) {
      inv.equipment[slot.id] = null;
    }
  }
  // Loadouts must not keep references to deleted items. The unarmed set is a
  // virtual token: it survives normalization and can never hold a real item.
  for (const setId of WEAPON_SET_IDS) {
    const set = inv.weaponSets.sets[setId];
    if (setId === UNARMED_SET_ID) {
      set.mainhand = UNARMED_ITEM_ID;
      set.offhand = null;
      continue;
    }
    if (set.mainhand && !idSet.has(set.mainhand)) set.mainhand = null;
    if (set.offhand && !idSet.has(set.offhand)) set.offhand = null;
    if (set.offhand && set.offhand === set.mainhand) set.offhand = null;
  }

  return inv;
}

export function getInventoryZone(inv: any, zoneId: string) {
  if (!inv) return null;
  if (zoneId === 'main') return inv;
  if (zoneId === TRASH_ZONE_ID) {
    if (!inv.trash || typeof inv.trash !== 'object') {
      inv.trash = {
        id: TRASH_ZONE_ID,
        name: 'Trash',
        capacity: { mode: 'grid', cols: TRASH_ZONE_COLS, rows: TRASH_ZONE_ROWS, maxWeight: 0 },
        placements: {}
      };
    }
    if (!inv.trash.placements || typeof inv.trash.placements !== 'object') inv.trash.placements = {};
    inv.trash.capacity = inv.trash.capacity ?? { mode: 'grid', cols: TRASH_ZONE_COLS, rows: TRASH_ZONE_ROWS, maxWeight: 0 };
    inv.trash.capacity.cols = TRASH_ZONE_COLS;
    inv.trash.capacity.rows = TRASH_ZONE_ROWS;
    return inv.trash;
  }
  return inv.containers?.find((c: any) => c.id === zoneId) ?? null;
}

export function findItemLocation(inv: any, itemId: string) {
  if (!inv || !itemId) return null;
  const sets = inv.weaponSets?.sets ?? {};
  for (const setId of WEAPON_SET_IDS) {
    const set = sets[setId] ?? {};
    for (const slot of ['mainhand', 'offhand'] as const) {
      if (String(set[slot] ?? '') === String(itemId)) {
        return { kind: 'weaponSet', set: setId, slot };
      }
    }
  }
  for (const slot of EQUIPMENT_SLOTS) {
    if (String(inv.equipment?.[slot.id] ?? '') === String(itemId)) return { kind: 'equipment', slot: slot.id };
  }
  if (inv.placements?.[itemId]) return { kind: 'main', zoneId: 'main' };
  if (inv.trash?.placements?.[itemId]) return { kind: 'trash', zoneId: TRASH_ZONE_ID };
  for (const container of inv.containers ?? []) {
    if (container.placements?.[itemId]) {
      return { kind: 'container', zoneId: container.id };
    }
  }
  return null;
}

/** Remove an item from every zone/loadout (in-memory; callers persist explicitly). */
export function removeItemFromInventory(inv: any, itemId: string) {
  if (!inv || !itemId) return false;
  let removed = false;
  const sets = inv.weaponSets?.sets ?? {};
  for (const setId of WEAPON_SET_IDS) {
    const set = sets[setId];
    if (!set) continue;
    for (const slot of ['mainhand', 'offhand'] as const) {
      if (String(set[slot] ?? '') === String(itemId)) {
        set[slot] = null;
        removed = true;
      }
    }
  }
  for (const slot of EQUIPMENT_SLOTS) {
    if (String(inv.equipment?.[slot.id] ?? '') === String(itemId)) {
      inv.equipment[slot.id] = null;
      removed = true;
    }
  }
  if (itemId in (inv.placements ?? {})) {
    delete inv.placements[itemId];
    removed = true;
  }
  if (itemId in (inv.trash?.placements ?? {})) {
    delete inv.trash.placements[itemId];
    removed = true;
  }
  for (const container of inv.containers ?? []) {
    if (itemId in (container.placements ?? {})) {
      delete container.placements[itemId];
      removed = true;
    }
  }
  return removed;
}

export function zoneUsedCells(zone: any) {
  let used = 0;
  for (const p of Object.values(zone?.placements ?? {})) {
    if (p) used += (p as any).w * (p as any).h;
  }
  return used;
}
