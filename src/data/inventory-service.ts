import { MODULE_ID } from '../constants';
import {
  normalizeActorInventory,
  normalizeCapacity,
  normalizePlacement,
  capacityFromWeight,
  MAIN_GRID_COLS,
  defaultItemGrid,
  defaultItemStackMax,
  normalizeItemGrid,
  DEFAULT_CONTAINERS,
  EQUIPMENT_SLOTS,
  WEAPON_SET_IDS,
  findItemLocation,
  getInventoryZone,
  removeItemFromInventory
} from './grid-model';
import {
  dnd5eItemType,
  equipmentSlotForItem,
  isTwoHandedWeapon,
  strengthCapacity
} from './dnd5e';
import { containerCapacity } from './container-capacity';
import { containerKindMatches, isContainerItem, normalizedContainerLimit } from './containers';
import { inventoryItemIds, isInventoryItem } from './inventory-items';
import { canEditInventory } from './permissions';
import { applyRevision, isStaleWrite, type InventoryWriteResult } from './inventory-sync';
import { canPlace, createGridState, findFirstAvailable, placeItem } from '../engine/grid-engine';
import { syncWeaponSetsFromEquipment } from './weapon-sets';

function settingsDefaults() {
  try {
    return {
      defaultCapacityMode: game.settings.get(MODULE_ID, 'defaultCapacityMode'),
      defaultCols: game.settings.get(MODULE_ID, 'defaultCols'),
      defaultRows: game.settings.get(MODULE_ID, 'defaultRows'),
      defaultMaxWeight: game.settings.get(MODULE_ID, 'defaultMaxWeight'),
      maxContainers: game.settings.get(MODULE_ID, 'maxContainers')
    };
  } catch (e) {
    return {};
  }
}

function normalizeZonePlacements(actor: any, zone: any, settings: any) {
  for (const id of Object.keys(zone.placements ?? {})) {
    const p = zone.placements[id];
    if (!p) continue;
    if (String(id).startsWith('arpg-coin:')) continue; // virtual coin token; handled by app
    const item = actor.items?.get?.(id);
    const normalized = normalizePlacement(
      p,
      item ? getItemGrid(item) : defaultItemGrid(dnd5eItemType(item)),
      zone.capacity.cols,
      zone.capacity.rows
    );
    // The Item's real quantity is the source of truth; a stale placement count
    // would make merges use the wrong number (e.g. 8 + 1 showing 2).
    if (item) normalized.stack = getItemStack(item);
    zone.placements[id] = normalized;
  }
  return zone;
}

/** dnd5e stores container membership as an item id in `system.container`. */
export function usesTwoHands(item: any): boolean {
  const versatileTwoHanded = item?.getFlag?.(MODULE_ID, 'twoHanded') === true;
  return isTwoHandedWeapon(item, versatileTwoHanded);
}

export function itemContainerId(item: any): string | null {
  const raw = item?.system?.container;
  if (typeof raw === 'string') return raw || null;
  if (raw && typeof raw === 'object') {
    const id = (raw as any).id ?? (raw as any)._id;
    return id ? String(id) : null;
  }
  return null;
}

/**
 * Foundry is the source of truth for both container membership and equipped
 * state. An item gets exactly one home: an equipment slot or one grid zone.
 */
function enforceFoundryPlacement(actor: any, inv: any, itemIds: string[]) {
  const available = new Set(
    (inv.containers ?? [])
      .filter((zone: any) => zone.available !== false && itemIds.includes(String(zone.id)))
      .map((zone: any) => String(zone.id))
  );
  const known = new Set(itemIds);

  for (const item of [...(actor?.items ?? [])]) {
    if (!isInventoryItem(item)) continue;
    const id = String(item.id);
    if (!known.has(id)) continue;

    // Weapons stored in any loadout have a dedicated home: active set mirrors
    // equipment slots only when dnd5e marks them equipped; inactive sets keep
    // the item reserved (unequipped, no grid).
    const setLocation = (() => {
      const sets = inv.weaponSets?.sets ?? {};
      for (const setId of WEAPON_SET_IDS) {
        const set = sets[setId];
        for (const slot of ['mainhand', 'offhand'] as const) {
          if (String(set?.[slot] ?? '') === String(id)) return { setId, slot };
        }
      }
      return null;
    })();
    if (setLocation) {
      // Trash staging wins over stale weapon-set/equipped refs.
      if (inv.trash?.placements?.[id]) {
        const kept = inv.trash.placements[id];
        removeItemFromInventory(inv, id);
        inv.trash.placements[id] = kept;
        continue;
      }
      const active = inv.weaponSets?.active;
      removeItemFromInventory(inv, id);
      inv.weaponSets.sets[setLocation.setId][setLocation.slot] = id;
      if (setLocation.setId === active && item?.system?.equipped === true) {
        const slots = usesTwoHands(item)
          ? ['mainhand', 'offhand']
          : [setLocation.slot];
        for (const slot of slots) inv.equipment[slot] = id;
      }
      continue;
    }

    if (item?.system?.equipped === true) {
      // If the item is already in trash, the trash staging action wins over a
      // stale Foundry equipped flag (app syncs equipped=false asynchronously).
      if (inv.trash?.placements?.[id]) {
        const kept = inv.trash.placements[id];
        removeItemFromInventory(inv, id);
        inv.trash.placements[id] = kept;
        continue;
      }
      // A slot chosen in our UI wins; otherwise infer one from the dnd5e item.
      const currentSlot = EQUIPMENT_SLOTS.find((slot) => inv.equipment?.[slot.id] === id)?.id ?? null;
      const slots = usesTwoHands(item)
        ? ['mainhand', 'offhand']
        : [currentSlot ?? equipmentSlotForItem(item, inv.equipment ?? {})];
      removeItemFromInventory(inv, id);
      let placed = false;
      for (const slot of slots) {
        if (!slot) continue;
        // Never steal a slot from another equipped item during a read.
        if (inv.equipment[slot] && String(inv.equipment[slot]) !== id) continue;
        inv.equipment[slot] = id;
        placed = true;
      }
      if (!placed) inv.placements[id] = null; // Equipped elsewhere: keep it out of every grid.
      continue;
    }

    const inTrash = !!inv.trash?.placements?.[id];
    const inMain = !!inv.placements?.[id];
    const inContainerZone = (inv.containers ?? []).find((c: any) => !!c?.placements?.[id]);
    const inRealZone = inMain || !!inContainerZone;

    // Stale duplicate: if present in trash AND a real zone, real zone wins.
    if (inTrash && inRealZone && inv.trash) {
      delete inv.trash.placements[id];
    }

    // If the item is ONLY in trash, treat trash as its authoritative zone.
    // (Trash is an internal ARPG grid zone, not a dnd5e container.)
    if (!inRealZone && inv.trash?.placements?.[id] && inv.trash) {
      const kept = inv.trash.placements[id];
      removeItemFromInventory(inv, id); // clears stale equipment/refs
      inv.trash.placements[id] = kept;
      continue;
    }

    const owner = itemContainerId(item);
    const zoneId = owner && owner !== id && available.has(owner) ? owner : 'main';
    const zone = getInventoryZone(inv, zoneId);
    if (!zone) continue;

    // Preserve placement only when it was already in the authoritative zone.
    // Cross-zone moves become unplaced in the target zone so auto-place can fit them.
    const kept = zone.placements?.[id] ?? null;
    removeItemFromInventory(inv, id); // Also clears stale trash/equipment refs.
    zone.placements[id] = kept;
  }
}

/** Keep placements valid after a zone grid was resized by a weight change. */
function reflowZonePlacements(actor: any, zone: any) {
  const cols = zone.capacity.cols;
  const rows = zone.capacity.rows;
  const enabled = Math.max(0, Math.min(cols * rows, Number(zone?.capacity?.spaces ?? cols * rows)));
  let state = createGridState(cols, rows, enabled);
  const placements: Record<string, any> = {};
  for (const [id, raw] of Object.entries(zone.placements ?? {})) {
    if (!raw) continue;
    if (String(id).startsWith('arpg-coin:')) {
      // Coin virtual tokens are placed by the app (depends on currency/config).
      placements[id] = raw as any;
      continue;
    }
    const placement = raw as any;
    const item = actor?.items?.get?.(id);
    const grid = item ? getItemGrid(item) : { w: placement.w, h: placement.h, rotatable: false };
    const token = {
      id,
      grid,
      stack: placement.stack ?? (item ? getItemStack(item) : { current: 1, max: 1 }),
      stackKey: placement.stackKey ?? item?.name ?? id
    };
    let next: any = null;
    if (placement.w <= cols && placement.h <= rows
      && canPlace(state, grid, placement.x, placement.y, placement.rotated)) {
      next = placeItem(state, token, placement.x, placement.y, placement.rotated);
    } else {
      const spot = findFirstAvailable(state, grid, placement.rotated);
      if (spot) next = placeItem(state, token, spot.x, spot.y, placement.rotated);
    }
    if (!next) continue; // No room: the app will try to auto-place it elsewhere.
    state = next;
    placements[id] = next.placements[id];
  }
  zone.placements = placements;
}

/**
 * One zone per carried container item, capped by the GM setting. Unused
 * backpack/quiver definitions remain as inactive placeholders.
 */
export function syncDynamicContainers(actor: any, inv: any, settings: any = {}) {
  const items: any[] = [...(actor?.items ?? [])];
  const limit = normalizedContainerLimit(settings.maxContainers ?? 1);
  const dynamic: any[] = [];
  for (const item of items) {
    if (!isInventoryItem(item) || !isContainerItem(item)) continue;
    const id = String(item.id);
    if (dynamic.some((zone) => zone.id === id)) continue;
    if (dynamic.length >= limit) break;
    const saved = inv.containers?.find((c: any) => c.id === id);
    dynamic.push({
      id,
      name: String(item.name ?? 'Container'),
      itemId: id,
      img: String(item.img ?? ''),
      available: true,
      capacity: { mode: 'manual', ...containerCapacity(item) },
      placements: saved?.placements ?? {}
    });
  }
  const dynamicIds = new Set(dynamic.map((zone) => zone.id));
  const placeholders = (inv.containers ?? [])
    .filter((c: any) => {
      if (dynamicIds.has(c.id)) return false;
      if (c.itemId && !dynamicIds.has(String(c.itemId))) return false;
      return !items.some((item) => dynamicIds.has(String(item.id)) && containerKindMatches(c, item));
    })
    .map((c: any) => ({ ...c, available: false, itemId: null }));
  for (const fallback of DEFAULT_CONTAINERS) {
    if (placeholders.some((c: any) => c.id === fallback.id) || dynamicIds.has(fallback.id)) continue;
    if (items.some((item) => dynamicIds.has(String(item.id)) && containerKindMatches(fallback, item))) continue;
    placeholders.push({ ...fallback, available: false, itemId: null, placements: {} });
  }
  placeholders.sort((a: any, b: any) => {
    const order = (c: any) => {
      const index = DEFAULT_CONTAINERS.findIndex((def) => def.id === c.id);
      return index < 0 ? DEFAULT_CONTAINERS.length : index;
    };
    return order(a) - order(b);
  });
  inv.containers = [...dynamic, ...placeholders];

  // Tab order is user-defined and survives later syncs of dynamic zones.
  const order: string[] = Array.isArray(inv.containerOrder)
    ? inv.containerOrder.map((id: any) => String(id))
    : [];
  if (order.length) {
    const rank = (id: string) => {
      const index = order.indexOf(id);
      return index < 0 ? order.length : index;
    };
    inv.containers.sort((a: any, b: any) => rank(String(a.id)) - rank(String(b.id)));
  }
}

export function getActorInventory(actor: any) {
  if (!actor) return null;
  const raw = actor.getFlag(MODULE_ID, 'inventory');
  const settings = settingsDefaults();
  const itemIds = inventoryItemIds([...(actor?.items ?? [])]);
  const inv = normalizeActorInventory(raw, itemIds, settings);

  // dnd5e's equipped flags are the source of truth even when another module
  // changes them: keep the active I/II loadout aligned before placing items.
  syncWeaponSetsFromEquipment(actor, inv);

  // World setting is authoritative when readable (no per-actor mode toggle).
  const configuredMode = settings.defaultCapacityMode;
  const mode = (configuredMode === 'strength' || configuredMode === 'manual')
    ? configuredMode
    : ((inv.capacity?.mode === 'strength' || inv.capacity?.mode === 'manual') ? inv.capacity.mode : 'manual');

  inv.capacity = normalizeCapacity({ ...(inv.capacity ?? {}), mode }, settings, MAIN_GRID_COLS);

  // Strength-based capacity: dnd5e encumbrance max, then STR x 15 lb.
  // Re-derive the grid so 4 lb always equals one available space.
  if (mode === 'strength') {
    const max = strengthCapacity(actor);
    if (max !== null) {
      inv.capacity = capacityFromWeight(max, { ...inv.capacity, mode: 'strength' });
    } else {
      // No STR data available: keep mode but avoid a misleading stale manual grid.
      inv.capacity = { ...inv.capacity, mode: 'strength' };
    }
  }

  syncDynamicContainers(actor, inv, settings);
  enforceFoundryPlacement(actor, inv, itemIds);
  normalizeZonePlacements(actor, inv, settings);
  for (const container of inv.containers) normalizeZonePlacements(actor, container, settings);
  if (inv.trash) normalizeZonePlacements(actor, inv.trash, settings);
  reflowZonePlacements(actor, inv);
  for (const container of inv.containers) {
    if (container.available !== false) reflowZonePlacements(actor, container);
  }
  if (inv.trash) reflowZonePlacements(actor, inv.trash);
  return inv;
}

/** Persist an inventory with an optimistic revision check. */
export async function setActorInventory(
  actor: any,
  data: any,
  options: { force?: boolean } = {}
): Promise<InventoryWriteResult> {
  if (!actor || !canEditInventory(game?.user, actor)) return { applied: false };
  const current = actor.getFlag?.(MODULE_ID, 'inventory');
  if (!options.force && isStaleWrite(current, data)) {
    return { applied: false, conflict: true, current };
  }
  const next = applyRevision(data, current, game?.user?.id ?? null);
  await actor.setFlag(MODULE_ID, 'inventory', next);
  return { applied: true, data: next };
}

export async function syncActorItems(actor: any) {
  if (!actor || !canEditInventory(game?.user, actor)) return null;
  const next = getActorInventory(actor);
  const current = actor.getFlag(MODULE_ID, 'inventory');
  if (JSON.stringify(current) !== JSON.stringify(next)) {
    await setActorInventory(actor, next);
  }
  return next;
}

export function getItemGrid(item: any) {
  if (!item) return defaultItemGrid();
  const fallback = defaultItemGrid(dnd5eItemType(item));
  const stored = item.getFlag(MODULE_ID, 'grid');
  return stored && typeof stored === 'object' ? normalizeItemGrid(stored, fallback) : fallback;
}

/** Persist edited dimensions on the Item; the updateItem hook reflows the grids. */
export async function setItemGrid(item: any, grid: any): Promise<boolean> {
  if (!item || (typeof item.update !== 'function' && typeof item.setFlag !== 'function')) return false;
  if (!canEditInventory(game?.user, item?.parent ?? item)) return false;
  const next = normalizeItemGrid(grid, getItemGrid(item));
  await item.setFlag(MODULE_ID, 'grid', {
    w: next.w,
    h: next.h,
    rotatable: next.rotatable
  });
  return true;
}

/** Explicit flag wins; otherwise dnd5e's per-type default decides. */
export function isItemStackable(item: any): boolean {
  if (!item) return false;
  const stored = item.getFlag?.(MODULE_ID, 'stackable');
  if (typeof stored === 'boolean') return stored;
  return defaultItemStackMax(dnd5eItemType(item)) > 1;
}

export function getItemStack(item: any) {
  if (!item) return { current: 1, max: 1 };
  const stored = item.getFlag(MODULE_ID, 'stack');
  const qty = Number(item.system?.quantity);
  const storedCurrent = Number(stored?.current);
  const current = Math.max(1, Math.floor(
    Number.isFinite(qty) ? qty : (Number.isFinite(storedCurrent) ? storedCurrent : 1)
  ));
  if (!isItemStackable(item)) return { current, max: 1 };
  const configured = Number(stored?.max);
  // The configured limit is authoritative. Never grow it to fit the quantity:
  // overflow is split into neighbour stacks by `splitOverflowStacks`.
  const max = Math.max(1, Math.floor(
    Number.isFinite(configured) ? configured : defaultItemStackMax(dnd5eItemType(item))
  ));
  return { current, max };
}

/**
 * Split stacks whose quantity exceeds their configured limit. A limit of 5 with
 * quantity 6 becomes a 5-stack plus a new 1-stack in the same zone; the limit
 * is never widened to absorb the overflow.
 */
export async function splitOverflowStacks(actor: any): Promise<boolean> {
  if (!actor || !canEditInventory(game?.user, actor)) return false;
  let changed = false;
  // One quantity can overflow by more than a full stack; repeat until it fits.
  for (let pass = 0; pass < 20; pass++) {
    const overflowing = [...(actor.items ?? [])]
      .filter(isInventoryItem)
      .find((item: any) => {
        if (!isItemStackable(item)) return false;
        const stack = getItemStack(item);
        return stack.current > stack.max;
      });
    if (!overflowing) break;

    const stack = getItemStack(overflowing);
    const max = stack.max;
    const overflow = stack.current - max;
    const inv = getActorInventory(actor);
    const location = findItemLocation(inv, String(overflowing.id));

    // Duplicate the document without its id; the new stack is a loose item.
    const data: any = typeof overflowing.toObject === 'function'
      ? overflowing.toObject()
      : { ...overflowing };
    delete data._id;
    delete data.id;
    data.system = { ...(data.system ?? {}), quantity: overflow, equipped: false, container: null };
    data.flags = { ...(data.flags ?? {}) };
    data.flags[MODULE_ID] = {
      ...(data.flags[MODULE_ID] ?? {}),
      stack: { current: overflow, max }
    };

    const created: any[] = await actor.createEmbeddedDocuments('Item', [data]);
    const newItem = created?.[0];
    if (!newItem) break;

    await overflowing.update({ 'system.quantity': max });
    await overflowing.setFlag(MODULE_ID, 'stack', { current: max, max });

    // Put the new stack in the same zone, at the first free cell.
    const zoneId = location?.kind === 'equipment' ? 'main' : (location?.zoneId ?? 'main');
    const zone = getInventoryZone(inv, zoneId);
    if (zone) {
      let state = createGridState(zone.capacity.cols, zone.capacity.rows);
      for (const [id, raw] of Object.entries(zone.placements ?? {})) {
        if (!raw || id === String(newItem.id)) continue;
        const it = actor.items?.get?.(id);
        const token = {
          id,
          grid: it ? getItemGrid(it) : { w: (raw as any).w, h: (raw as any).h, rotatable: false },
          stack: (raw as any).stack ?? { current: 1, max: 1 },
          stackKey: it?.name ?? id
        };
        const placed = placeItem(
          state, token, (raw as any).x, (raw as any).y, (raw as any).rotated === true
        );
        if (placed) state = placed;
      }
      const grid = getItemGrid(newItem);
      const token = {
        id: String(newItem.id), grid, stack: { current: overflow, max }, stackKey: newItem.name
      };
      const spot = findFirstAvailable(state, grid, false);
      if (spot) {
        const placed = placeItem(state, token, spot.x, spot.y, false);
        if (placed) zone.placements[String(newItem.id)] = placed.placements[String(newItem.id)];
      }
    }
    await setActorInventory(actor, inv, { force: true });
    changed = true;
  }
  return changed;
}


export function getItemProperties(item: any) {
  return {
    grid: getItemGrid(item),
    stack: getItemStack(item),
    stackable: isItemStackable(item)
  };
}
/** Save dimensions, stackable state and stack limit together from the properties window. */
export async function setItemProperties(item: any, props: any): Promise<boolean> {
  if (!item || (typeof item.update !== 'function' && typeof item.setFlag !== 'function')) return false;
  if (!canEditInventory(game?.user, item?.parent ?? item)) return false;
  const grid = normalizeItemGrid(props?.grid, getItemGrid(item));
  const stackable = props?.stackable === true;
  const current = getItemStack(item).current;
  const requested = Math.floor(Number(props?.stackMax));
  const max = stackable ? Math.max(1, Math.min(99, Number.isFinite(requested) ? requested : 1)) : 1;
  await item.update({
    [`flags.${MODULE_ID}.grid`]: { w: grid.w, h: grid.h, rotatable: grid.rotatable },
    [`flags.${MODULE_ID}.stackable`]: stackable,
    [`flags.${MODULE_ID}.stack`]: { current, max }
  });
  // Lowering the limit below the current quantity splits the excess into a new stack.
  await splitOverflowStacks(item.parent);
  return true;
}
