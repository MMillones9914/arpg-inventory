/** Collect embedded Item document updates and flush as one batch. */

export type ItemUpdate = { _id: string; [key: string]: any };

export function mergeItemUpdate(updates: Map<string, ItemUpdate>, id: string, changes: Record<string, any>) {
  if (!id || !changes || !Object.keys(changes).length) return;
  const existing = updates.get(id) ?? { _id: id };
  updates.set(id, { ...existing, ...changes });
}

export async function flushItemUpdates(actor: any, updates: Map<string, ItemUpdate>) {
  if (!actor || !updates.size) return;
  const list = [...updates.values()];
  updates.clear();
  // The inventory flag is already saved by the caller; mark these writes so
  // the hooks do not treat them as external equipment changes.
  await actor.updateEmbeddedDocuments('Item', list, { arpgInventoryInternal: true });
}

export async function deleteItems(actor: any, ids: string[]) {
  const valid = ids.filter(Boolean);
  if (!actor || !valid.length) return;
  await actor.deleteEmbeddedDocuments('Item', valid);
}
