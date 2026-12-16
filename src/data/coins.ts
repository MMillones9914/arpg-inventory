// Pure coin/currency helpers. No Foundry globals.

export type CoinKey = 'pp' | 'gp' | 'ep' | 'sp' | 'cp';

export const COIN_KEYS: CoinKey[] = ['pp', 'gp', 'ep', 'sp', 'cp'];

export interface CoinRangeConfig {
  /** Max quantity for this tier (inclusive). Ignored for 'high' except as label aid. */
  max: number;
  w: number;
  h: number;
}

export interface CoinConfig {
  enabled: boolean;
  name: string;
  img: string;
  low: CoinRangeConfig;   // qty <= low.max
  mid: CoinRangeConfig;   // qty <= mid.max
  high: CoinRangeConfig;  // qty > mid.max
}

export type CoinConfigMap = Record<CoinKey, CoinConfig>;

export const DEFAULT_COIN_CONFIG: CoinConfigMap = {
  pp: { enabled: true, name: 'Platinum', img: 'icons/commodities/currency/coin-embossed-skull-gold.webp', low: { max: 10, w: 1, h: 1 }, mid: { max: 50, w: 1, h: 2 }, high: { max: 999999, w: 2, h: 2 } },
  gp: { enabled: true, name: 'Gold',     img: 'icons/commodities/currency/coin-embossed-crown-gold.webp', low: { max: 10, w: 1, h: 1 }, mid: { max: 50, w: 1, h: 2 }, high: { max: 999999, w: 2, h: 2 } },
  ep: { enabled: true, name: 'Electrum', img: 'icons/commodities/currency/coin-engraved-waves-copper.webp', low: { max: 10, w: 1, h: 1 }, mid: { max: 50, w: 1, h: 2 }, high: { max: 999999, w: 2, h: 2 } },
  sp: { enabled: true, name: 'Silver',   img: 'icons/commodities/currency/coin-embossed-unicorn-silver.webp', low: { max: 10, w: 1, h: 1 }, mid: { max: 50, w: 1, h: 2 }, high: { max: 999999, w: 2, h: 2 } },
  cp: { enabled: true, name: 'Copper',   img: 'icons/commodities/currency/coin-engraved-moon-silver.webp', low: { max: 10, w: 1, h: 1 }, mid: { max: 50, w: 1, h: 2 }, high: { max: 999999, w: 2, h: 2 } }
};

function posInt(v: any, fallback: number, min = 1, max = 10): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function nonNegInt(v: any, fallback: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

function normalizeRange(raw: any, fallback: CoinRangeConfig): CoinRangeConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    max: nonNegInt(src.max, fallback.max),
    w: posInt(src.w, fallback.w, 1, 10),
    h: posInt(src.h, fallback.h, 1, 10)
  };
}

export function normalizeCoinConfig(raw: any): CoinConfigMap {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {} as CoinConfigMap;
  for (const key of COIN_KEYS) {
    const def = DEFAULT_COIN_CONFIG[key];
    const c = src[key] && typeof src[key] === 'object' ? src[key] : {};
    const low = normalizeRange(c.low, def.low);
    const mid = normalizeRange(c.mid, def.mid);
    const high = normalizeRange(c.high, def.high);
    // ensure sensible ordering
    const lowMax = Math.max(0, low.max);
    const midMax = Math.max(lowMax, mid.max);
    out[key] = {
      enabled: typeof c.enabled === 'boolean' ? c.enabled : def.enabled,
      name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : def.name,
      img: typeof c.img === 'string' && c.img.trim() ? c.img.trim() : def.img,
      low: { ...low, max: lowMax },
      mid: { ...mid, max: midMax },
      high: { ...high, max: Number.MAX_SAFE_INTEGER }
    };
  }
  return out;
}

export function coinRangeForAmount(config: CoinConfig, amount: number): 'low' | 'mid' | 'high' {
  const qty = Math.max(0, Math.floor(Number(amount) || 0));
  if (qty <= config.low.max) return 'low';
  if (qty <= config.mid.max) return 'mid';
  return 'high';
}

export function coinGridForAmount(config: CoinConfig, amount: number): { w: number; h: number } {
  const tier = coinRangeForAmount(config, amount);
  const r = config[tier];
  return { w: r.w, h: r.h };
}

export function coinVirtualId(key: CoinKey): string {
  return `arpg-coin:${key}`;
}

export function isCoinVirtualId(id: any): id is string {
  return typeof id === 'string' && id.startsWith('arpg-coin:');
}

export function coinKeyFromVirtualId(id: string): CoinKey | null {
  if (!isCoinVirtualId(id)) return null;
  const key = id.slice('arpg-coin:'.length) as CoinKey;
  return COIN_KEYS.includes(key) ? key : null;
}

export function getActorCurrencyAmount(actor: any, key: CoinKey): number {
  const raw = actor?.system?.currency?.[key];
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function readActorCurrency(actor: any): Record<CoinKey, number> {
  const out = {} as Record<CoinKey, number>;
  for (const key of COIN_KEYS) out[key] = getActorCurrencyAmount(actor, key);
  return out;
}
