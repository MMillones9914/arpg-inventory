import { MODULE_ID } from '../constants';
import { warn } from '../utils/logger';
import { canEditInventory } from '../data/permissions';
import { syncAttackMode } from '../data/dnd5e';
import { getActorInventory, getItemGrid, splitOverflowStacks, syncActorItems } from '../data/inventory-service';
import { notifyRemoteInventoryUpdate, refreshInventoryForActor } from '../input/keybindings';
import { isInventoryBatchActive } from '../utils/inventory-batch';
import { COIN_KEYS, coinGridForAmount, coinVirtualId, normalizeCoinConfig, readActorCurrency, splitCoinStacks, type CoinKey } from '../data/coins';
import { canPlace, createGridState, findFirstAvailable, placeItem } from '../engine/grid-engine';


const syncing = new WeakSet();
const INVENTORY_FLAG = `flags.${MODULE_ID}.inventory`;

function ownsChange(actor: any, userId: string) {
  return game.user?.id === userId && canEditInventory(game.user, actor);
}

/** Local writers normalize the flag; every client refreshes its open panel. */
async function syncAndRefresh(actor: any, userId: string, forceWrite = false) {
  // The caller is writing several documents at once and will save the complete
  // inventory itself; syncing here would auto-place items in the wrong cell.
  if (isInventoryBatchActive()) return;
  // Equipment changes from other modules must be persisted by whichever client
  // can edit the actor, not only by the user that triggered the change.
  if (forceWrite || ownsChange(actor, userId)) await syncActorItems(actor);
  refreshInventoryForActor(actor);
}

function touchesInventoryFlag(changes: any): boolean {
  const keys = Object.keys(changes ?? {});
  return keys.some((key) => key === INVENTORY_FLAG || key.startsWith(`${INVENTORY_FLAG}.`));
}

function currencyFits(actor: any, proposedCurrency: Record<string, number>): { ok: boolean; missing: CoinKey[] } {
  try {
    const cfg = normalizeCoinConfig((game as any).settings?.get?.('arpg-inventory', 'coinConfig'));
    const inv = getActorInventory(actor);
    if (!inv) return { ok: true, missing: [] };
    const cols = inv.capacity.cols;
    const rows = inv.capacity.rows;
    const enabled = Math.max(0, Math.min(cols * rows, Number(inv?.capacity?.spaces ?? cols * rows)));
    let state = createGridState(cols, rows, enabled);

    for (const [id, placement] of Object.entries<any>(inv.placements ?? {})) {
      if (!placement || String(id).startsWith('arpg-coin:')) continue;
      const item = actor?.items?.get?.(id);
      if (!item) continue;
      const grid = getItemGrid(item);
      const rotated = placement.rotated === true;
      const w = rotated ? grid.h : grid.w;
      const h = rotated ? grid.w : grid.h;
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
        const x = (placement.x ?? 0) + dx; const y = (placement.y ?? 0) + dy;
        if (x >= 0 && y >= 0 && x < cols && y < rows) (state as any).cells[`${x},${y}`] = id;
      }
      (state as any).placements[id] = { x: placement.x, y: placement.y, w, h, rotated };
    }

    const missing: CoinKey[] = [];
    for (const key of COIN_KEYS) {
      const c = cfg[key];
      const amount = Math.max(0, Math.floor(Number(proposedCurrency[key] ?? 0) || 0));
      if (!c?.enabled || amount <= 0) continue;
      const chunks = splitCoinStacks(amount, c.stackMax);
      for (let index = 0; index < chunks.length; index++) {
        const chunk = chunks[index];
        const g = coinGridForAmount(c, chunk);
        const grid = { w: g.w, h: g.h, rotatable: true };
        const id = coinVirtualId(key, index);
        const existing = inv.placements?.[id];
        const rotated = existing?.rotated === true;
        const token = { id, grid, stack: { current: chunk, max: c.stackMax }, stackKey: `coin:${key}:${index}` };
        const tryPlace = (x: number, y: number, useRotation: boolean) => {
          const next = placeItem(state, token, x, y, useRotation);
          if (!next) return false;
          state = next;
          return true;
        };
        let placed = false;
        if (existing && canPlace(state, grid, existing.x, existing.y, rotated)) {
          placed = tryPlace(existing.x, existing.y, rotated);
        }
        if (!placed) {
          const spot = findFirstAvailable(state, grid, rotated)
            ?? (rotated ? findFirstAvailable(state, grid, false) : null);
          if (spot) placed = tryPlace(spot.x, spot.y, rotated && canPlace(state, grid, spot.x, spot.y, rotated));
        }
        if (!placed) { missing.push(key); break; }
      }
    }
    return { ok: missing.length === 0, missing };
  } catch (_e) {
    return { ok: true, missing: [] };
  }
}

export function registerDnd5eHooks() {
  Hooks.on('preUpdateActor', (actor: any, changes: any) => {
    const currencyChanges = changes?.system?.currency;
    if (!currencyChanges || typeof currencyChanges !== 'object') return;
    const current = readActorCurrency(actor);
    const proposed: any = { ...current };
    let increased = false;
    for (const key of COIN_KEYS) {
      if (currencyChanges[key] === undefined) continue;
      const next = Math.max(0, Math.floor(Number(currencyChanges[key]) || 0));
      if (next > (current[key] ?? 0)) increased = true;
      proposed[key] = next;
    }
    if (!increased) return;
    const fit = currencyFits(actor, proposed);
    if (!fit.ok) {
      ui.notifications?.warn?.(`No hay espacio en el inventario para estas monedas (${fit.missing.join(', ').toUpperCase()}).`);
      return false;
    }
  });



  Hooks.on('createItem', async (item, options, userId) => {
    const actor = item?.parent;
    if (!actor || actor.documentName !== 'Actor') return;
    if (!actor.isOwner && !game.user?.isGM) return;
    if (syncing.has(actor)) return;
    syncing.add(actor);
    try {
      await syncAndRefresh(actor, userId, item?.system?.equipped === true);
    } catch (e) {
      warn('createItem sync failed', e);
    } finally {
      syncing.delete(actor);
    }
  });

  Hooks.on('deleteItem', async (item, options, userId) => {
    const actor = item?.parent;
    if (!actor || actor.documentName !== 'Actor') return;
    if (!actor.isOwner && !game.user?.isGM) return;
    if (syncing.has(actor)) return;
    syncing.add(actor);
    try {
      await syncAndRefresh(actor, userId, item?.system?.equipped === true);
    } catch (e) {
      warn('deleteItem sync failed', e);
    } finally {
      syncing.delete(actor);
    }
  });

  Hooks.on('updateActor', async (actor, changes, options, userId) => {
    if (changes?.system?.currency) {
      refreshInventoryForActor(actor);
    }
    if (!actor?.isOwner && !game.user?.isGM) return;
    const keys = Object.keys(changes ?? {});
    const touchesStrength = keys.some((key) => /^system\.(abilities\.str|attributes\.encumbrance)/.test(key))
      || !!changes?.system?.abilities?.str
      || !!changes?.system?.attributes?.encumbrance;
    const flagChange = touchesInventoryFlag(changes);
    if (!touchesStrength && !flagChange) return;
    if (syncing.has(actor)) return;
    syncing.add(actor);
    try {
      if (flagChange && game.user?.id !== userId) {
        // Another client won the revision race; keep its version and reload.
        notifyRemoteInventoryUpdate(actor);
      } else if (touchesStrength) {
        await syncAndRefresh(actor, userId);
      }
    } catch (e) {
      warn('updateActor sync failed', e);
    } finally {
      syncing.delete(actor);
    }
  });

  Hooks.on('updateItem', async (item, changes, options, userId) => {
    const actor = item?.parent;
    if (!actor || actor.documentName !== 'Actor') return;
    if (!actor.isOwner && !game.user?.isGM) return;
    const fields = ['container', 'equipped', 'quantity', 'attunement', 'uses', 'type', 'rarity', 'damage', 'attack'];
    const keys = Object.keys(changes ?? {});
    const touchesData = keys
      .some((key) => fields.some((field) => key === `system.${field}` || key.startsWith(`system.${field}.`)))
      || fields.some((field) => field in (changes?.system ?? {}));
    const touchesHands = keys.some((key) => key === `flags.${MODULE_ID}.twoHanded`);
    const touchesEquipped = keys.some((key) => key === 'system.equipped')
      || 'equipped' in (changes?.system ?? {});
    // Our own document writes carry this option; they already saved the flag.
    const externalEquip = touchesEquipped && options?.arpgInventoryInternal !== true;
    const touchesGrid = keys.some((key) => [
      `flags.${MODULE_ID}.grid`,
      `flags.${MODULE_ID}.stackable`,
      `flags.${MODULE_ID}.stack`
    ].includes(key));
    if (!touchesData && !touchesHands && !touchesGrid) return;
    if (touchesHands && ownsChange(actor, userId)) {
      await syncAttackMode(item, item.getFlag?.(MODULE_ID, 'twoHanded') === true);
    }
    // A quantity above the configured limit is split instead of widening it.
    const touchesQuantity = keys.some((key) => key === 'system.quantity')
      || 'quantity' in (changes?.system ?? {});
    if (touchesQuantity && ownsChange(actor, userId)) {
      await splitOverflowStacks(actor);
    }
    if (syncing.has(actor)) return;
    syncing.add(actor);
    try {
      await syncAndRefresh(actor, userId, externalEquip);
    } catch (e) {
      warn('updateItem sync failed', e);
    } finally {
      syncing.delete(actor);
    }
  });
}
