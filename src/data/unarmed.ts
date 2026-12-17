// Unarmed strike is a virtual loadout entry: set III never creates or edits a
// real Item document. This module only supplies display data and detection.

import { UNARMED_ICON, UNARMED_ITEM_ID } from './grid-model';

export function isUnarmedVirtualId(id: any): boolean {
  return String(id ?? '') === UNARMED_ITEM_ID;
}

/** Recognizes dnd5e's unarmed strike so it is never stored in sets I/II. */
export function isUnarmedStrikeItem(item: any): boolean {
  if (!item) return false;
  if (isUnarmedVirtualId(item.id)) return true;
  const name = String(item.name ?? '').toLowerCase();
  if (/^(unarmed strike|ataque desarmado)$/.test(name)) return true;
  const base = String(item.system?.type?.baseItem ?? item.system?.baseItem ?? '').toLowerCase();
  if (/unarmed|desarmad/.test(base)) return true;
  const subtype = String(item.system?.type?.value ?? '').toLowerCase();
  return subtype === 'natural' && /unarmed|desarmad/.test(name);
}

/**
 * Synthetic item for the weapon bar/info panel. If the actor owns a real
 * unarmed strike document, its name and image are reused; otherwise the core
 * fist icon is shown. No document is created or equipped by this helper.
 */
export function unarmedItem(actor?: any) {
  const real = [...(actor?.items ?? [])].find(
    (item: any) => !isUnarmedVirtualId(item?.id) && isUnarmedStrikeItem(item) && !!item?.id
  );
  return {
    id: UNARMED_ITEM_ID,
    name: String(real?.name ?? 'Unarmed Strike'),
    img: String(real?.img ?? UNARMED_ICON),
    type: 'weapon',
    system: {
      equipped: true,
      rarity: 'common',
      type: { value: 'natural' },
      damage: { base: '1' },
      range: { reach: 5, units: 'ft' },
      activities: []
    },
    getFlag: () => null
  };
}
