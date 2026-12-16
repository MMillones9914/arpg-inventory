import { describe, expect, it } from 'vitest';
import { coinGridForAmount, coinRangeForAmount, normalizeCoinConfig } from '../../src/data/coins';

describe('coin config', () => {
  it('selects size by amount ranges (low/medium/high)', () => {
    const cfg = normalizeCoinConfig({
      gp: {
        enabled: true,
        name: 'Gold',
        img: 'icons/gp.webp',
        low: { max: 10, w: 1, h: 1 },
        mid: { max: 50, w: 2, h: 2 },
        high: { max: 999999, w: 3, h: 2 }
      }
    }).gp;

    expect(coinRangeForAmount(cfg, 1)).toBe('low');
    expect(coinRangeForAmount(cfg, 10)).toBe('low');
    expect(coinGridForAmount(cfg, 10)).toEqual({ w: 1, h: 1 });

    expect(coinRangeForAmount(cfg, 11)).toBe('mid');
    expect(coinRangeForAmount(cfg, 50)).toBe('mid');
    expect(coinGridForAmount(cfg, 50)).toEqual({ w: 2, h: 2 });

    expect(coinRangeForAmount(cfg, 51)).toBe('high');
    expect(coinGridForAmount(cfg, 500)).toEqual({ w: 3, h: 2 });
  });

  it('normalizes bad values and keeps range ordering', () => {
    const cfg = normalizeCoinConfig({
      sp: { low: { max: 20, w: 0, h: 99 }, mid: { max: 5, w: 2, h: 1 }, high: { w: 1, h: 1 } }
    }).sp;
    expect(cfg.low.max).toBe(20);
    expect(cfg.mid.max).toBe(20); // clamped to >= low
    expect(cfg.low.w).toBe(1);
    expect(cfg.low.h).toBe(10);
  });
});
