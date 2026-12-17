// Pure helpers that mirror dnd5e's real equipped state into our saved weapon
// sets. Other modules only change Item.system.equipped: no direct integration
// with them is needed, we simply treat Foundry as the source of truth.

import { MODULE_ID } from '../constants';
import {
  UNARMED_ITEM_ID,
  UNARMED_SET_ID,
  WEAPON_SET_IDS,
  normalizeWeaponSets,
  type WeaponSetId
} from './grid-model';
import { dnd5eItemType, isTwoHandedWeapon } from './dnd5e';
import { isInventoryItem } from './inventory-items';
import { isUnarmedStrikeItem } from './unarmed';

export interface EquippedHands {
  mainhand: string | null;
  offhand: string | null;
}

function needsBothHands(item: any): boolean {
  return isTwoHandedWeapon(item, item?.getFlag?.(MODULE_ID, 'twoHanded') === true);
}

/**
 * Hands currently equipped in dnd5e. A two-handed weapon is stored once: the
 * equipment layer mirrors it into both hand slots. A lone weapon keeps the
 * hand it had in the active set, so removing a main hand does not silently
 * move the remaining weapon to the other hand.
 */
export function equippedWeaponHands(actor: any, preferred: EquippedHands = { mainhand: null, offhand: null }): EquippedHands {
  const equipped = [...(actor?.items ?? [])].filter(
    (item: any) => isInventoryItem(item) && item?.system?.equipped === true
  );
  // Unarmed strike belongs to set III only; it is never a real set I/II hand.
  const weapons = equipped.filter(
    (item: any) => dnd5eItemType(item).toLowerCase() === 'weapon' && !isUnarmedStrikeItem(item)
  );

  const twoHanded = weapons.find((item: any) => needsBothHands(item));
  if (twoHanded) return { mainhand: String(twoHanded.id), offhand: null };

  let mainhand: string | null = null;
  let offhand: string | null = null;
  for (const item of weapons) {
    const id = String(item.id);
    if (!mainhand && String(preferred.mainhand ?? '') === id) {
      mainhand = id;
      continue;
    }
    if (!offhand && String(preferred.offhand ?? '') === id) {
      offhand = id;
      continue;
    }
    if (!mainhand) mainhand = id;
    else if (!offhand) offhand = id;
  }

  // dnd5e shields do not carry a slot either; a shield fills a free offhand.
  const shield = equipped.find((item: any) => dnd5eItemType(item).toLowerCase() === 'shield');
  if (shield && !offhand && shield.id !== mainhand) offhand = String(shield.id);

  return { mainhand, offhand };
}

/**
 * Reconcile the saved I/II loadouts with the weapons that are actually
 * equipped. If the current hands match an existing set, that set becomes the
 * active one; otherwise the active set is updated in place. Equipped weapons
 * are removed from the other set so an item never belongs to two loadouts.
 * Returns true when the saved weapon sets changed.
 */
export function syncWeaponSetsFromEquipment(actor: any, inv: any): boolean {
  if (!inv) return false;
  inv.weaponSets = normalizeWeaponSets(inv.weaponSets);
  const active = inv.weaponSets.active;
  const saved = inv.weaponSets.sets[active];
  const preferred: EquippedHands = {
    mainhand: saved.mainhand ?? inv.equipment?.mainhand ?? null,
    offhand: saved.offhand ?? inv.equipment?.offhand ?? null
  };
  const hands = equippedWeaponHands(actor, preferred);

  // Unequipping everything keeps the saved loadouts intact: the weapons are
  // still stored in their set, ready for the next switch.
  if (!hands.mainhand && !hands.offhand) return false;

  const equippedIds = new Set<string>([hands.mainhand, hands.offhand].filter(Boolean) as string[]);
  // Set III is virtual/unarmed-only, so real weapons can only land in I or II.
  const realSetIds = WEAPON_SET_IDS.filter((setId) => setId !== UNARMED_SET_ID);
  let target: WeaponSetId = realSetIds.includes(active) ? active : realSetIds[0];
  let bestScore = -1;
  for (const setId of [target, ...realSetIds.filter((id) => id !== target)]) {
    const set = inv.weaponSets.sets[setId];
    const score = [...equippedIds].filter((id) => set.mainhand === id || set.offhand === id).length;
    if (score > bestScore) {
      bestScore = score;
      target = setId;
    }
  }

  const changed = target !== active
    || String(inv.weaponSets.sets[target].mainhand ?? '') !== String(hands.mainhand ?? '')
    || String(inv.weaponSets.sets[target].offhand ?? '') !== String(hands.offhand ?? '');

  inv.weaponSets.active = target;
  inv.weaponSets.sets[target] = { ...hands };
  for (const setId of WEAPON_SET_IDS) {
    if (setId === target) continue;
    const set = inv.weaponSets.sets[setId];
    for (const id of equippedIds) {
      if (set.mainhand === id) set.mainhand = null;
      if (set.offhand === id) set.offhand = null;
    }
  }
  return changed;
}
