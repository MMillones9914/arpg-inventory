import { describe, expect, it } from 'vitest';
import { isInventoryBatchActive, withInventoryBatch } from '../../src/utils/inventory-batch';

describe('inventory batch', () => {
  it('keeps the batch active only while the writes run', async () => {
    expect(isInventoryBatchActive()).toBe(false);
    const seen: boolean[] = [];
    const result = await withInventoryBatch(async () => {
      seen.push(isInventoryBatchActive());
      await Promise.resolve();
      seen.push(isInventoryBatchActive());
      return 'done';
    });
    expect(result).toBe('done');
    expect(seen).toEqual([true, true]);
    expect(isInventoryBatchActive()).toBe(false);
  });

  it('restores the depth when the work fails', async () => {
    await expect(withInventoryBatch(async () => {
      throw new Error('boom');
    })).rejects.toThrow('boom');
    expect(isInventoryBatchActive()).toBe(false);
  });
});
