import { describe, expect, it } from 'vitest';
import { coinGridForAmount, coinImgForAmount, coinRangeForAmount, normalizeCoinConfig, splitCoinStacks } from '../../src/data/coins';

describe('coin config', () => {
  it('selects size and image by amount ranges (low/medium/high)', () => {
    const cfg = normalizeCoinConfig({
      gp: {
        enabled: true,
        name: 'Gold',
        mainImg: 'icons/gp-main.webp',
        stackMax: 50,
        low: { max: 10, w: 1, h: 1, img: 'icons/gp-low.webp' },
        mid: { max: 50, w: 2, h: 2, img: 'icons/gp-mid.webp' },
        high: { max: 999999, w: 3, h: 2, img: 'icons/gp-high.webp' }
      }
    }).gp;

    expect(coinRangeForAmount(cfg, 1)).toBe('low');
    expect(coinGridForAmount(cfg, 10)).toEqual({ w: 1, h: 1 });
    expect(coinImgForAmount(cfg, 10)).toBe('icons/gp-low.webp');

    expect(coinRangeForAmount(cfg, 11)).toBe('mid');
    expect(coinGridForAmount(cfg, 50)).toEqual({ w: 2, h: 2 });
    expect(coinImgForAmount(cfg, 50)).toBe('icons/gp-mid.webp');

    expect(coinRangeForAmount(cfg, 51)).toBe('high');
    expect(coinGridForAmount(cfg, 500)).toEqual({ w: 3, h: 2 });
    expect(coinImgForAmount(cfg, 500)).toBe('icons/gp-high.webp');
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

  it('splits currency amount into physical stacks by max', () => {
    expect(splitCoinStacks(0, 50)).toEqual([]);
    expect(splitCoinStacks(10, 50)).toEqual([10]);
    expect(splitCoinStacks(50, 50)).toEqual([50]);
    expect(splitCoinStacks(120, 50)).toEqual([50, 50, 20]);
  });
});
