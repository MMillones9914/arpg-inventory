// Unarmed strike uses a REAL Item from the actor's inventory. Nothing is
// synthesized: set III simply stores that document's id like any other set.

import { findItemLocation } from './grid-model';

/** Inline SVG so the button needs no asset file and inherits currentColor. */
export const UNARMED_FIST_SVG = '<svg class="arpginv-weapon-set__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
  + '<path d="M6.8 10.4V7.8a1.5 1.5 0 0 1 3 0v2.6m0-3.9a1.5 1.5 0 0 1 3 0v3.9m0-3.2a1.5 1.5 0 0 1 3 0v3.2m0-1.7a1.5 1.5 0 0 1 3 0v7.5c0 3.4-2.1 6.3-5.3 6.3h-2.1c-2.6 0-4.8-1.8-5.3-4.3l-.7-3.4a1.6 1.6 0 0 1 2.9-1.2l.8 1.1v-1.2"/>'
  + '</svg>';

const UNARMED_NAME = /(unarmed|desarmad|sin\s*arma|puño|puno|fist|puing|mano\s*desnuda)/i;

/** Recognizes the actor's real unarmed-strike item by name or base item. */
export function isUnarmedStrikeItem(item: any): boolean {
  if (!item || !item.id) return false;
  const name = String(item.name ?? '');
  if (UNARMED_NAME.test(name)) return true;
  const base = String(item.system?.type?.baseItem ?? item.system?.baseItem ?? '');
  return /unarmed|fist|desarmad/i.test(base);
}

/** First real unarmed-strike document owned by the actor, if any. */
export function findUnarmedStrikeItem(actor: any): any {
  const items = [...(actor?.items ?? [])];
  return items.find((item: any) => isUnarmedStrikeItem(item)) ?? null;
}

/** True when the actor owns an unarmed-strike item we can put in set III. */
export function actorHasUnarmedStrike(actor: any): boolean {
  return !!findUnarmedStrikeItem(actor);
}

/**
 * The unarmed item lives in set III, not in the grid. This mirrors what the
 * other loadouts do: the real document is reserved and only equipped while
 * its set is active.
 */
export function unarmedItemIsReserved(inv: any, itemId: string): boolean {
  if (!inv || !itemId) return false;
  return String(inv.weaponSets?.sets?.III?.mainhand ?? '') === String(itemId)
    && !findItemLocation(inv, itemId);
}
