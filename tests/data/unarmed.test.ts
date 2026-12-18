import { describe, expect, it } from 'vitest';
import {
  UNARMED_FIST_SVG,
  actorHasUnarmedStrike,
  findUnarmedStrikeItem,
  isUnarmedStrikeItem
} from '../../src/data/unarmed';

const actorWith = (items: any[]) => ({ items });

describe('unarmed strike item detection', () => {
  it('matches real item names in several languages', () => {
    expect(isUnarmedStrikeItem({ id: 'a', name: 'Unarmed Strike' })).toBe(true);
    expect(isUnarmedStrikeItem({ id: 'b', name: 'Ataque desarmado' })).toBe(true);
    expect(isUnarmedStrikeItem({ id: 'c', name: 'Puño' })).toBe(true);
    expect(isUnarmedStrikeItem({ id: 'd', name: 'Longsword' })).toBe(false);
    expect(isUnarmedStrikeItem({ name: 'Unarmed Strike' })).toBe(false);
  });

  it('finds the actor document and reports ownership', () => {
    const item = { id: 'fist', name: 'Unarmed Strike' };
    const actor = actorWith([{ id: 'sword', name: 'Longsword' }, item]);
    expect(findUnarmedStrikeItem(actor)).toBe(item);
    expect(actorHasUnarmedStrike(actor)).toBe(true);
    expect(actorHasUnarmedStrike(actorWith([]))).toBe(false);
  });

  it('uses an inline SVG fist with no external asset', () => {
    expect(UNARMED_FIST_SVG).toContain('<svg');
    expect(UNARMED_FIST_SVG).toContain('</svg>');
    expect(UNARMED_FIST_SVG).not.toContain('<img');
  });
});
