import { describe, expect, it } from 'vitest';
import {
  coinGridForAmount,
  coinImgForAmount,
  coinRangeForAmount,
  coinSummary,
  coinTotalCount,
  coinTotalGp,
  currencyAfterRemovingStack,
  normalizeCoinConfig,
  splitCoinStacks
} from '../../src/data/coins';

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

  it('summarizes every denomination, including disabled ones', () => {
    const cfg = normalizeCoinConfig(null);
    const currency = { pp: 3, gp: 120, ep: 0, sp: 45, cp: 600 };
    const rows = coinSummary(cfg, currency);

    expect(rows.map((row) => row.key)).toEqual(['pp', 'gp', 'ep', 'sp', 'cp']);
    expect(rows[0].enabled).toBe(false);
    expect(rows[0].total).toBe(3);
    const gp = rows.find((row) => row.key === 'gp');
    expect(gp?.total).toBe(120);
    expect(gp?.stacks).toBe(3);
    expect(gp?.stackMax).toBe(50);
  });

  it('computes total coin count and total value in gp', () => {
    const currency = { pp: 2, gp: 10, ep: 4, sp: 5, cp: 100 };
    expect(coinTotalCount(currency)).toBe(121);
    // 20 + 10 + 2 + 0.5 + 1 = 33.5 gp
    expect(coinTotalGp(currency)).toBe(33.5);
  });

  it('removes one stack from currency without going negative or mutating input', () => {
    const currency = { pp: 0, gp: 20, ep: 0, sp: 0, cp: 0 };
    const next = currencyAfterRemovingStack(currency, 'gp', 50);
    expect(next.gp).toBe(0);
    expect(currency.gp).toBe(20);

    const partial = currencyAfterRemovingStack(currency, 'gp', 8);
    expect(partial.gp).toBe(12);
    expect(partial).not.toBe(currency);
  });
});
