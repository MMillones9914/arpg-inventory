// Coalesces document writes triggered by one inventory action into a single
// refresh. Shared by the app (writer) and the hooks/keybindings (listeners).

let batchDepth = 0;

/** Group several document writes into one visible refresh. */
export async function withInventoryBatch<T>(work: () => Promise<T> | T): Promise<T> {
  batchDepth++;
  try {
    return await work();
  } finally {
    batchDepth--;
  }
}

export function isInventoryBatchActive() {
  return batchDepth > 0;
}
