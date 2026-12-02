import { describe, it, expect } from 'vitest';
import {
  createGridState,
  canPlace,
  placeItem,
  removeItem,
  rotateItem,
  findFirstAvailable,
  placeOrStack,
  splitStack,
  splitDragAmount,
  dimensions,
  itemIdAt,
  swapItems
} from '../../src/engine/grid-engine';

describe('grid-engine', () => {
  it('places and removes items', () => {
    const state = createGridState(5, 5);
    const grid = { w: 2, h: 1, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 1, max: 1 } }, 0, 0);
    expect(placed).not.toBeNull();
    expect(canPlace(placed, grid, 0, 0)).toBe(false);
    const removed = removeItem(placed,'a');
    expect(canPlace(removed, grid, 0, 0)).toBe(true);
  });

  it('detects collision and bounds', () => {
    const state = createGridState(3, 3);
    const grid = { w: 2, h: 2, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 1, max: 1 } }, 2, 2);
    expect(placed).toBeNull(); // out of bounds
    const placed2 = placeItem(state, { id:'a', grid, stack: { current: 1, max: 1 } }, 0, 0);
    const placed3 = placeItem(placed2, { id:'b', grid, stack: { current: 1, max: 1 } }, 1, 1);
    expect(placed3).toBeNull(); // overlap
  });

  it('rotates item', () => {
    const state = createGridState(5, 5);
    const grid = { w: 2, h: 1, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 1, max: 1 } }, 0, 0);
    const rotated = rotateItem(placed,'a');
    expect(rotated).not.toBeNull();
    expect(rotated.placements.a.w).toBe(1);
    expect(rotated.placements.a.h).toBe(2);
  });

  it('finds first available', () => {
    const state = createGridState(3, 3);
    const grid = { w: 1, h: 1, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 1, max: 1 } }, 0, 0);
    const spot = findFirstAvailable(placed, grid);
    expect(spot).toEqual({ x: 1, y: 0 });
  });

  it('finds first available using rotated dimensions', () => {
    const grid = { w: 2, h: 3, rotatable: true };
    const blocker = { w: 1, h: 1, rotatable: true };
    const state = placeItem(
      createGridState(3, 3),
      { id: 'blocker', grid: blocker, stack: { current: 1, max: 1 } },
      0,
      0
    );
    expect(findFirstAvailable(state, grid, true)).toEqual({ x: 0, y: 1 });
  });

  it('stacks items', () => {
    const state = createGridState(5, 5);
    const grid = { w: 1, h: 1, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 1, max: 5 }, stackKey:'potion' }, 0, 0);
    const res = placeOrStack(placed, { id:'b', grid, stack: { current: 2, max: 5 }, stackKey:'potion' }, 0, 0);
    expect(res).not.toBeNull();
    expect(res.consumed).toBe(true);
    expect(res.state.placements.a.stack.current).toBe(3);
  });

  it('merges two half-full stacks into one', () => {
    const state = createGridState(5, 5);
    const grid = { w: 1, h: 1, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 4, max: 8 }, stackKey:'potion' }, 0, 0);
    const res = placeOrStack(placed, { id:'b', grid, stack: { current: 4, max: 8 }, stackKey:'potion' }, 0, 0);
    expect(res).not.toBeNull();
    expect(res.consumed).toBe(true);
    expect(res.state.placements.a.stack.current).toBe(8);
    expect(res.state.placements.b).toBeUndefined();
  });

  it('merges a small stack into a reduced one using its real count', () => {
    const state = createGridState(5, 5);
    const grid = { w: 1, h: 1, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 8, max: 10 }, stackKey:'potion' }, 0, 0);
    const res = placeOrStack(placed, { id:'b', grid, stack: { current: 1, max: 10 }, stackKey:'potion' }, 0, 0);
    expect(res).not.toBeNull();
    expect(res.consumed).toBe(true);
    expect(res.state.placements.a.stack.current).toBe(9);
    expect(res.state.placements.b).toBeUndefined();
  });

  it('partially merges stacks, leaving the remainder as a new stack', () => {
    const state = createGridState(5, 5);
    const grid = { w: 1, h: 1, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 5, max: 8 }, stackKey:'potion' }, 0, 0);
    const res = placeOrStack(placed, { id:'b', grid, stack: { current: 5, max: 8 }, stackKey:'potion' }, 0, 0);
    expect(res).not.toBeNull();
    expect(res.consumed).toBe(false);
    expect(res.partial).toBe(true);
    expect(res.moved).toBe(3);
    expect(res.remainder).toBe(2);
    expect(res.state.placements.a.stack.current).toBe(8);
    expect(res.state.placements.b.stack.current).toBe(2);
    expect(res.state.placements.a.x).toBe(0);
    expect(res.state.placements.b.x).toBe(1);
  });

  it('takes half rounded up with Shift and one with Ctrl', () => {
    expect(splitDragAmount(5, 'half')).toBe(3);
    expect(splitDragAmount(4, 'half')).toBe(2);
    expect(splitDragAmount(2, 'half')).toBe(1);
    expect(splitDragAmount(5, 'one')).toBe(1);
    expect(splitDragAmount(1, 'one')).toBe(0);
    expect(splitDragAmount(1, 'half')).toBe(0);
  });

  it('splits stack', () => {
    const state = createGridState(5, 5);
    const grid = { w: 1, h: 1, rotatable: true };
    const placed = placeItem(state, { id:'a', grid, stack: { current: 5, max: 5 }, stackKey:'potion' }, 0, 0);
    const res = splitStack(placed,'a', 2,'b');
    expect(res).not.toBeNull();
    expect(res.state.placements.a.stack.current).toBe(3);
    expect(res.state.placements.b.stack.current).toBe(2);
  });

  it('swaps two container positions and reports the item under a cell', () => {
    const bag = { w: 2, h: 2, rotatable: true };
    let state = createGridState(6, 6);
    state = placeItem(state, { id: 'bag-a', grid: bag }, 0, 0);
    state = placeItem(state, { id: 'bag-b', grid: bag }, 3, 1);
    expect(itemIdAt(state, 4, 2)).toBe('bag-b');
    const swapped = swapItems(state, 'bag-a', 'bag-b', { grid: bag, rotated: false });
    expect(swapped).not.toBeNull();
    expect(swapped.placements['bag-a']).toMatchObject({ x: 3, y: 1, w: 2, h: 2 });
    expect(swapped.placements['bag-b']).toMatchObject({ x: 0, y: 0, w: 2, h: 2 });
    expect(itemIdAt(swapped, 0, 0)).toBe('bag-b');
    expect(Object.keys(swapped.placements)).toHaveLength(2);
  });

  it('clamps swapped bags when their sizes differ', () => {
    let state = createGridState(6, 6);
    state = placeItem(state, { id: 'big', grid: { w: 2, h: 2 } }, 0, 0);
    state = placeItem(state, { id: 'small', grid: { w: 1, h: 2 } }, 5, 4);
    const swapped = swapItems(state, 'big', 'small', { grid: { w: 2, h: 2 }, rotated: false });
    expect(swapped).not.toBeNull();
    expect(swapped.placements.big).toMatchObject({ x: 4, y: 4 });
    expect(swapped.placements.small).toMatchObject({ x: 0, y: 0 });
  });

  it('rejects swaps that cannot fit and swaps of the same item', () => {
    let state = createGridState(2, 2);
    state = placeItem(state, { id: 'a', grid: { w: 2, h: 2 } }, 0, 0);
    expect(swapItems(state, 'a', 'a')).toBeNull();
    expect(swapItems(state, 'a', 'missing')).toBeNull();
    expect(itemIdAt(state, 0, 0)).toBe('a');
  });

  it('dimensions helper', () => {
    expect(dimensions({ w: 2, h: 3 }, true)).toEqual({ w: 3, h: 2 });
  });
});
