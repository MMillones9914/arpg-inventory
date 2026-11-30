// Builds the real dnd5e Item context options for an item displayed outside a
// dnd5e sheet. The inventory element supplies View/Edit/Equip/Favorite/... and
// its own action handlers, so our grid behaves like the native inventory.

/** dnd5e's registered inventory custom element, or null when unavailable. */
function inventoryElementClass(): any {
  try {
    const custom = typeof customElements !== 'undefined' ? customElements : null;
    return (globalThis as any)?.dnd5e?.applications?.components?.InventoryElement
      ?? custom?.get?.('dnd5e-inventory')
      ?? null;
  } catch (e) {
    return null;
  }
}

export function buildDnd5eItemContextOptions(actor: any, item: any, target: any): any[] | null {
  const Inventory = inventoryElementClass();
  if (typeof Inventory?.prototype?._getContextOptions !== 'function') return null;

  // A minimal host object is enough: dnd5e only reads the actor, the sheet
  // (for view/edit dialogs) and calls its own prototype methods for actions.
  const host: any = Object.create(Inventory.prototype);
  host.actor = actor;
  const sheet: any = actor?.sheet;
  host.app = sheet && typeof sheet._openDocumentSheet === 'function' ? sheet : {
    expandedSections: new Map(),
    _openDocumentSheet: (doc: any) => doc?.sheet?.render?.(true)
  };
  if (!host.app.expandedSections) host.app.expandedSections = new Map();
  return host._getContextOptions(item, target) ?? [];
}
