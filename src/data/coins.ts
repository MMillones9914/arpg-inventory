// Pure coin/currency helpers. No Foundry globals.

export type CoinKey = 'pp' | 'gp' | 'ep' | 'sp' | 'cp';
export const COIN_KEYS: CoinKey[] = ['pp', 'gp', 'ep', 'sp', 'cp'];

export interface CoinRangeConfig {
  /** Max quantity for this tier (inclusive). */
  max: number;
  w: number;
  h: number;
  img: string;
}

export interface CoinConfig {
  enabled: boolean;
  name: string;
  /** Icon shown in the inventory coin counter (right side of cells/weight). */
  mainImg: string;
  /** Max amount per physical coin stack in the grid. */
  stackMax: number;
  low: CoinRangeConfig;   // qty <= low.max
  mid: CoinRangeConfig;   // qty <= mid.max
  high: CoinRangeConfig;  // qty > mid.max
}

export type CoinConfigMap = Record<CoinKey, CoinConfig>;

const DEFAULTS: Record<CoinKey, { name: string; img: string }> = {
  pp: { name: 'Platinum', img: 'icons/commodities/currency/coin-embossed-skull-gold.webp' },
  gp: { name: 'Gold',     img: 'icons/commodities/currency/coin-embossed-crown-gold.webp' },
  ep: { name: 'Electrum', img: 'icons/commodities/currency/coin-engraved-waves-copper.webp' },
  sp: { name: 'Silver',   img: 'icons/commodities/currency/coin-embossed-unicorn-silver.webp' },
  cp: { name: 'Copper',   img: 'icons/commodities/currency/coin-engraved-moon-silver.webp' }
};

function mkDefault(key: CoinKey): CoinConfig {
  const d = DEFAULTS[key];
  return {
    enabled: key === 'gp' || key === 'sp' || key === 'cp', // common coins on by default
    name: d.name,
    mainImg: d.img,
    stackMax: 50,
    low: { max: 10, w: 1, h: 1, img: d.img },
    mid: { max: 50, w: 1, h: 2, img: d.img },
    high: { max: Number.MAX_SAFE_INTEGER, w: 2, h: 2, img: d.img }
  };
}

export const DEFAULT_COIN_CONFIG: CoinConfigMap = {
  pp: mkDefault('pp'), gp: mkDefault('gp'), ep: mkDefault('ep'), sp: mkDefault('sp'), cp: mkDefault('cp')
};

function posInt(v: any, fallback: number, min = 1, max = 99): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function dimInt(v: any, fallback: number): number { return posInt(v, fallback, 1, 10); }
function nonNegInt(v: any, fallback: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}
function str(v: any, fallback: string): string {
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

function normalizeRange(raw: any, fallback: CoinRangeConfig): CoinRangeConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    max: nonNegInt(src.max, fallback.max),
    w: dimInt(src.w, fallback.w),
    h: dimInt(src.h, fallback.h),
    img: str(src.img, fallback.img)
  };
}

export function normalizeCoinConfig(raw: any): CoinConfigMap {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {} as CoinConfigMap;
  for (const key of COIN_KEYS) {
    const def = DEFAULT_COIN_CONFIG[key];
    const c = src[key] && typeof src[key] === 'object' ? src[key] : {};
    // backward compat: old `img` field
    const mainImg = str(c.mainImg ?? c.img, def.mainImg);
    const low = normalizeRange({ ...c.low, img: c.low?.img ?? c.img ?? mainImg }, def.low);
    const mid = normalizeRange({ ...c.mid, img: c.mid?.img ?? c.img ?? mainImg }, def.mid);
    const high = normalizeRange({ ...c.high, img: c.high?.img ?? c.img ?? mainImg }, def.high);
    const lowMax = Math.max(0, low.max);
    const midMax = Math.max(lowMax, mid.max);
    out[key] = {
      enabled: typeof c.enabled === 'boolean' ? c.enabled : def.enabled,
      name: str(c.name, def.name),
      mainImg,
      stackMax: posInt(c.stackMax, def.stackMax, 1, 9999),
      low: { ...low, max: lowMax, img: str(c.low?.img ?? c.img, mainImg) },
      mid: { ...mid, max: midMax, img: str(c.mid?.img ?? c.img, mainImg) },
      high: { ...high, max: Number.MAX_SAFE_INTEGER, img: str(c.high?.img ?? c.img, mainImg) }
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

export function coinImgForAmount(config: CoinConfig, amount: number): string {
  const tier = coinRangeForAmount(config, amount);
  return config[tier].img || config.mainImg;
}

export function coinVirtualId(key: CoinKey, index = 0): string {
  return `arpg-coin:${key}:${index}`;
}

export function isCoinVirtualId(id: any): id is string {
  return typeof id === 'string' && id.startsWith('arpg-coin:');
}

export function coinKeyFromVirtualId(id: string): CoinKey | null {
  if (!isCoinVirtualId(id)) return null;
  const parts = id.split(':'); // arpg-coin, key, index
  const key = parts[1] as CoinKey;
  return COIN_KEYS.includes(key) ? key : null;
}

export function coinIndexFromVirtualId(id: string): number {
  if (!isCoinVirtualId(id)) return 0;
  const parts = id.split(':');
  const n = Math.floor(Number(parts[2] ?? 0));
  return Number.isFinite(n) && n >= 0 ? n : 0;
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

/** Standard 5e value of one coin, expressed in gold pieces. */
export const COIN_GP_VALUE: Record<CoinKey, number> = {
  pp: 10, gp: 1, ep: 0.5, sp: 0.1, cp: 0.01
};

export interface CoinSummaryRow {
  key: CoinKey;
  name: string;
  enabled: boolean;
  total: number;
  stackMax: number;
  stacks: number;
  img: string;
}

/**
 * General information shown in the coin popup. Disabled denominations are
 * included: they are still real currency on the actor even if they have no
 * icon in the inventory counter/grid.
 */
export function coinSummary(config: CoinConfigMap, currency: Record<CoinKey, number>): CoinSummaryRow[] {
  const rows: CoinSummaryRow[] = [];
  for (const key of COIN_KEYS) {
    const c = config[key];
    const total = Math.max(0, Math.floor(Number(currency?.[key] ?? 0) || 0));
    rows.push({
      key,
      name: c?.name ?? DEFAULTS[key].name,
      enabled: c?.enabled === true,
      total,
      stackMax: c?.stackMax ?? DEFAULT_COIN_CONFIG[key].stackMax,
      stacks: splitCoinStacks(total, c?.stackMax ?? DEFAULT_COIN_CONFIG[key].stackMax).length,
      img: c?.mainImg || c?.low?.img || DEFAULTS[key].img
    });
  }
  return rows;
}

/** Total number of physical coins, regardless of denomination. */
export function coinTotalCount(currency: Record<CoinKey, number>): number {
  return COIN_KEYS.reduce((sum, key) => sum + Math.max(0, Math.floor(Number(currency?.[key] ?? 0) || 0)), 0);
}

/** Total worth of the actor's currency in gp (integer copper avoids drift). */
export function coinTotalGp(currency: Record<CoinKey, number>): number {
  const copper = COIN_KEYS.reduce((sum, key) => {
    const amount = Math.max(0, Math.floor(Number(currency?.[key] ?? 0) || 0));
    return sum + amount * Math.round(COIN_GP_VALUE[key] * 100);
  }, 0);
  return copper / 100;
}

/** Currency left after deleting one physical stack; never goes negative. */
export function currencyAfterRemovingStack(
  currency: Record<CoinKey, number>,
  key: CoinKey,
  amount: number
): Record<CoinKey, number> {
  const next = { ...currency } as Record<CoinKey, number>;
  const current = Math.max(0, Math.floor(Number(next[key] ?? 0) || 0));
  const removed = Math.max(0, Math.floor(Number(amount) || 0));
  next[key] = Math.max(0, current - removed);
  return next;
}

/** Split a denomination amount into stack chunks by configured max. */
export function splitCoinStacks(amount: number, stackMax: number): number[] {
  const total = Math.max(0, Math.floor(Number(amount) || 0));
  const max = Math.max(1, Math.floor(Number(stackMax) || 1));
  if (total <= 0) return [];
  const out: number[] = [];
  let remaining = total;
  while (remaining > 0) {
    const take = Math.min(max, remaining);
    out.push(take);
    remaining -= take;
  }
  return out;
}
