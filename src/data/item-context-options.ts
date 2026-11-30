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
  // dnd5e exposes `actor` and `app` as getter-only accessors; a plain
  // assignment throws in strict mode, so shadow them with own data properties.
  const define = (key: string, value: any) => Object.defineProperty(host, key, {
    value, configurable: true, writable: true
  });
  define('actor', actor);
  const sheet: any = actor?.sheet;
  const app = sheet && typeof sheet._openDocumentSheet === 'function' ? sheet : {
    expandedSections: new Map(),
    _openDocumentSheet: (doc: any) => doc?.sheet?.render?.(true)
  };
  if (!app.expandedSections) app.expandedSections = new Map();
  define('app', app);
  return host._getContextOptions(item, target) ?? [];
}
