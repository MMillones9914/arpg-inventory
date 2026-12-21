// Pure D&D 5e helpers. No Foundry globals, safe to unit-test.

export { canEditInventory, canViewInventory } from './permissions';

/** Maximum carried weight for a dnd5e actor in pounds. */
export function strengthCapacity(actor: any): number | null {
  // dnd5e computes encumbrance max from STR; prefer it when present.
  const enc = actor?.system?.attributes?.encumbrance;
  const encMax = Number(enc?.max);
  if (Number.isFinite(encMax) && encMax > 0) return encMax;

  // Some sheets expose it under movement/encumbrance or differently shaped data.
  const encMaxAlt = Number(enc?.value?.max ?? enc?.max?.value);
  if (Number.isFinite(encMaxAlt) && encMaxAlt > 0) return encMaxAlt;

  // Fallback: STR score * 15 (dnd5e default carrying capacity rule).
  const str = actor?.system?.abilities?.str;
  const strValue = Number(
    (typeof str === 'object' && str !== null ? str?.value ?? str?.total ?? str?.score : str)
  );
  if (Number.isFinite(strValue) && strValue > 0) return strValue * 15;

  // Last resort: try common legacy/variant paths.
  const legacy = Number(actor?.system?.abilities?.str?.mod ?? NaN);
  // mod alone is not enough to derive capacity; ignore.

  return null;
}

/** Map a dnd5e item to our inventory type key (used for default grid/stack). */
export function dnd5eItemType(item: any): string {
  const type = String(item?.type ?? 'default');
  const subtype = String(item?.system?.type?.value ?? item?.system?.subtype ?? '').toLowerCase();
  if (type === 'consumable' && /amm|ammunition|arrow|bolt/.test(subtype)) return 'ammo';
  if (type === 'equipment' && /focus/.test(subtype)) return 'spellcastingFocus';
  return type;
}

/** Normalize dnd5e properties (Set, array or legacy object). */
export function itemProperties(item: any): string[] {
  const raw = item?.system?.properties;
  if (Array.isArray(raw)) return raw.map((value) => String(value).toLowerCase());
  if (raw instanceof Set) return [...raw].map((value) => String(value).toLowerCase());
  if (!raw || typeof raw !== 'object') return [];
  return Object.keys(raw).filter((key) => !!raw[key]).map((key) => key.toLowerCase());
}

export type WeaponHands = 'one' | 'two' | 'versatile' | null;

/** How many hands a weapon uses, from dnd5e property keys (`two`, `ver`). */
export function weaponHands(item: any): WeaponHands {
  if (dnd5eItemType(item).toLowerCase() !== 'weapon') return null;
  const props = itemProperties(item);
  if (props.includes('two') || props.includes('two-handed') || props.includes('twohanded')) return 'two';
  if (props.includes('ver') || props.includes('versatile')) return 'versatile';
  return 'one';
}

/** Versatile weapons only take both slots when explicitly set to two hands. */
export function isTwoHandedWeapon(item: any, versatileTwoHanded = false): boolean {
  const hands = weaponHands(item);
  return hands === 'two' || (hands === 'versatile' && versatileTwoHanded === true);
}

/** True when the actor has weapon mastery for this item's base id. */
export function hasWeaponMastery(item: any, actor: any): boolean {
  const base = String(item?.system?.type?.baseItem ?? '');
  if (!base) return false;
  const mastered = actor?.system?.traits?.weaponProf?.mastery?.value;
  if (mastered instanceof Set) return mastered.has(base);
  if (Array.isArray(mastered)) return mastered.includes(base);
  if (mastered && typeof mastered === 'object') return !!mastered[base];
  return false;
}

/** Candidate equipment slots for an item equipped in Foundry, in priority order. */
export function equipmentSlotsForItem(item: any): string[] {
  if (item?.system?.equipped !== true) return [];
  const type = dnd5eItemType(item).toLowerCase();
  const subtype = String(item?.system?.type?.value ?? '').toLowerCase();
  const name = String(item?.name ?? '').toLowerCase();
  const label = `${subtype} ${name}`;

  if (type === 'ammo') return ['ammo'];
  // Two-handed weapons are expanded to both slots by the caller; one-handed
  // weapons use the first free hand.
  if (type === 'weapon') return ['mainhand', 'offhand'];
  if (type === 'shield' || subtype === 'shield') return ['offhand', 'mainhand'];
  if (/ring/.test(label)) return ['ring1', 'ring2'];
  if (/amulet|necklace|torc|pendant/.test(label)) return ['neck'];
  if (/cloak|mantle|cape/.test(label)) return ['back'];
  if (/boot|shoe|foot/.test(label)) return ['feet'];
  if (/glove|gauntlet/.test(label)) return ['hands'];
  if (/bracer|wrist|vambrace/.test(label)) return ['wrist'];
  if (/belt|girdle/.test(label)) return ['waist'];
  if (/helmet|helm|headband|circlet/.test(label)) return ['head'];
  if (/shoulder|pauldron/.test(label)) return ['shoulders'];
  if (/armor|breastplate|plate|chainmail|leather/.test(label) || type === 'armor') return ['body'];
  return ['body'];
}

/** Pick the first candidate slot that is free (or already holds this item). */
export function equipmentSlotForItem(item: any, occupied: Record<string, any> = {}) {
  const candidates = equipmentSlotsForItem(item);
  if (!candidates.length) return null;
  const id = String(item?.id ?? '');
  return candidates.find((slot) => !occupied[slot] || String(occupied[slot]) === id) ?? candidates[0];
}

export type AttunementState = 'none' | 'required' | 'attuned';

export function attunementState(item: any): AttunementState {
  const raw = item?.system?.attunement;
  if (Number(raw) === 2 || raw === true) return 'attuned';
  if (Number(raw) === 1) return 'required';
  return 'none';
}

export function usesLabel(item: any): string | null {
  const uses = item?.system?.uses;
  if (!uses || typeof uses !== 'object') return null;
  const value = Number(uses.value);
  const max = Number(uses.max);
  if (!Number.isFinite(value) && !Number.isFinite(max)) return null;
  const per = uses.per ? `/${String(uses.per)}` : '';
  return `${Number.isFinite(value) ? value : 0}/${Number.isFinite(max) ? max : 0}${per}`;
}

export interface WeaponSummary {
  name: string;
  rarity: string;
  damage: string | null;
  attack: string | null;
  properties: string[];
  range: string | null;
  attunement: AttunementState;
  uses: string | null;
}

function signed(value: number): string {
  return `${value >= 0 ? '+' : ''}${value}`;
}

function propertyNames(item: any): string[] {
  return itemProperties(item);
}

/** Compact data for the single weapon-info space. */
export function weaponSummary(item: any): WeaponSummary | null {
  if (!item) return null;
  const system = item.system ?? {};
  const parts = Array.isArray(system.damage?.parts) ? system.damage.parts : [];
  const damage = parts
    .map((part: any) => String(part?.[0] ?? part?.formula ?? ''))
    .filter(Boolean)
    .join(' + ');
  const bonus = Number(system.attack?.bonus);
  const range = system.range?.value ?? system.range;
  return {
    name: String(item.name ?? ''),
    rarity: String(system.rarity ?? ''),
    damage: damage || null,
    attack: Number.isFinite(bonus) ? signed(bonus) : null,
    properties: propertyNames(item).slice(0, 4),
    range: range ? String(range) : null,
    attunement: attunementState(item),
    uses: usesLabel(item)
  };
}

export interface EquippedInfo {
  name: string;
  itemType: string;
  rarity: string;
  damage: string | null;
  damageTypes: string[];
  altDamage: string | null;
  damageModifiers: string | null;
  range: string | null;
  throwRange: string | null;
  mastery: string | null;
  hasMastery: boolean;
  attunement: AttunementState;
  properties: string[];
}

/** Normalize dnd5e scale dice (e.g. `d6`, `{number:null, faces:6}`) to `1d6`. */
function dieText(raw: any): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'object') {
    // ScaleValueTypeDice stores faces/number separately and exposes formula/die.
    const candidates = [(raw as any).formula, (raw as any).die, (raw as any).value];
    for (const candidate of candidates) {
      const text = dieText(candidate);
      if (text) return text;
    }
    const faces = Number((raw as any).faces ?? (raw as any).sides);
    if (Number.isFinite(faces) && faces > 0) {
      const number = Number((raw as any).number);
      const count = Number.isFinite(number) && number > 0 ? Math.round(number) : 1;
      return `${count}d${Math.round(faces)}`;
    }
    return null;
  }
  const text = String(raw).trim().toLowerCase().replace(/\s+/g, '');
  const match = text.match(/^(\d*)d(\d+)$/);
  if (!match) return null;
  const count = match[1] ? Number(match[1]) : 1;
  const faces = Number(match[2]);
  if (!Number.isFinite(count) || count <= 0 || !Number.isFinite(faces) || faces <= 0) return null;
  return `${count}d${faces}`;
}

/** Safe property lookup for dotted dnd5e roll-data paths. */
function getPath(source: any, path: string): any {
  if (source === undefined || source === null) return undefined;
  if (Object.prototype.hasOwnProperty.call(source, path)) return source[path];
  return path.split('.').reduce((value: any, part: string) =>
    value === undefined || value === null ? undefined : value[part], source);
}

/** Numeric value from a raw roll-data entry (number, string, Proficiency, etc.). */
function numericFrom(raw: any): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const text = raw.trim();
    return /^[+-]?\d+(?:\.\d+)?$/.test(text) ? Number(text) : null;
  }
  if (raw && typeof raw === 'object') {
    for (const key of ['value', 'total', 'mod', 'term', 'number']) {
      const value = numericFrom((raw as any)[key]);
      if (value !== null) return value;
    }
  }
  return null;
}

/**
 * Roll data sources in priority order. dnd5e exposes `@mod`, `@prof`, `@scale.*`
 * and every other stat through these APIs; use them instead of guessing.
 */
function rollDataSources(item: any, actor: any): any[] {
  const sources: any[] = [];
  const add = (factory?: () => any) => {
    try {
      const data = factory?.();
      if (data && typeof data === 'object') sources.push(data);
    } catch { /* optional APIs only */ }
  };
  add(() => firstAttackActivity(item)?.getRollData?.({ deterministic: true }));
  add(() => item?.getRollData?.({ deterministic: true }));
  add(() => actor?.getRollData?.({ deterministic: true }));
  if (actor?.system) sources.push(actor.system);
  if (actor) sources.push(actor);
  if (item?.system) sources.push(item.system);
  if (item) sources.push(item);
  return sources;
}

/** Resolve any dnd5e `@token` from the real actor/item roll data. */
function lookupTokenValue(token: string, item: any, actor: any): any {
  const key = token.trim().replace(/^@/, '');
  if (!key) return null;
  const sources = rollDataSources(item, actor);

  if (key === 'mod') {
    for (const source of sources) {
      const value = numericFrom(getPath(source, 'mod'));
      if (value !== null) return value;
    }
    return abilityModifier(actor, damageAbility(item, actor));
  }
  if (key === 'prof' || key === 'pb') {
    for (const source of sources) {
      for (const path of ['prof', 'attributes.prof', 'attributes.proficiency']) {
        const value = numericFrom(getPath(source, path));
        if (value !== null) return value;
      }
    }
    return proficiencyBonus(actor);
  }
  const abilityMatch = key.match(/^abilities\.([a-z]{3})\.mod$/i);
  if (abilityMatch) {
    for (const source of sources) {
      const value = numericFrom(getPath(source, key));
      if (value !== null) return value;
    }
    return abilityModifier(actor, abilityMatch[1].toLowerCase());
  }

  for (const source of sources) {
    const value = getPath(source, key);
    if (value !== undefined && value !== null) return value;
  }
  return null;
}

/** Text inserted into a formula for a resolved roll-data token. */
function tokenReplacement(value: any): string | null {
  const die = dieText(value);
  if (die) return die;
  const number = numericFrom(value);
  return number === null ? null : signed(number);
}

/**
 * Resolve `@scale.<class>.<id>` die tokens before generic token handling.
 * dnd5e writes `1@scale.monk.die`; replacing only the token would yield
 * `11d6`, so consume any numeric prefix and rebuild the die term.
 */
function replaceScaleTokens(text: string | null | undefined, item?: any, actor?: any): string | null {
  if (text === null || text === undefined) return null;
  const value = String(text);
  if (!value.includes('@scale.')) return value;
  return value.replace(/(\d*)@scale\.([\w.]+)/gi, (full, prefix: string, path: string) => {
    const raw = lookupTokenValue(`scale.${path}`, item, actor);
    const die = dieText(raw);
    if (die) {
      const match = die.match(/^(\d*)d(\d+)$/i);
      const leading = prefix.replace('@', '');
      if (match) return leading ? `${leading}d${match[2]}` : die;
      return die;
    }
    const number = numericFrom(raw);
    if (number === null) return full;
    return `${prefix.replace('@', '')}${number}`;
  });
}

function damageFormula(raw: any, item?: any, actor?: any): string | null {
  if (typeof raw === 'string') {
    const text = replaceScaleTokens(raw, item, actor);
    return text ? resolveDamageText(text, item, actor) : null;
  }
  // Live dnd5e exposes `formula` as a getter; persisted/simplified data keeps
  // the custom text under `custom.formula` instead.
  const sourceFormula = String(raw?.formula ?? raw?.custom?.formula ?? '').trim();
  const sourceBonus = String(raw?.bonus ?? '').trim();
  const formula = replaceScaleTokens(sourceFormula, item, actor) ?? '';
  const bonusRaw = replaceScaleTokens(sourceBonus, item, actor) ?? '';

  // Martial Arts replaces the normal `1 + @mod` unarmed damage. dnd5e can leave
  // that old term as a bonus; showing both would duplicate the modifier.
  const usesScaleDie = /@scale\./i.test(sourceFormula) || /@scale\./i.test(String(raw?.custom?.formula ?? ''));
  const redundantUnarmedBonus = usesScaleDie && /^\s*1\s*\+\s*@mod\s*$/i.test(sourceBonus);
  const bonus = redundantUnarmedBonus ? '' : bonusRaw;

  // Resolve the formula before appending anything, otherwise `@mod` can leak
  // into the panel whenever the item also has a damage bonus.
  const resolvedFormula = resolveDamageText(formula, item, actor) ?? '';
  if (resolvedFormula && bonus && bonus !== '@mod') {
    const resolvedBonus = resolveDamageText(bonus, item, actor) ?? bonus;
    if (resolvedBonus && resolvedBonus !== '+0' && resolvedBonus !== '0') {
      return `${resolvedFormula} ${/^[+-]/.test(resolvedBonus) ? resolvedBonus : `+ ${resolvedBonus}`}`
        .replace(/\s+/g, ' ').trim();
    }
  }
  return resolvedFormula || null;
}

/** Normalize a damage line so repeated numeric terms can be compared. */
function normalizeDamageText(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s*\+\s*/g, ' + ')
    .replace(/(\d)\s+(\d)/g, '$1 + $2')
    .replace(/\+\s*\+/g, '+')
    .trim();
}

/** Drop repeated numeric terms (e.g. `1 + 3 + 1 + 3` -> `1 + 3`). */
function dedupeNumericTerms(text: string): string {
  const seen = new Set<string>();
  const terms = text.split(/\s*\+\s*/).map((term) => term.trim()).filter(Boolean);
  const kept: string[] = [];
  for (const term of terms) {
    if (/^[+-]?\d+(?:\.\d+)?$/.test(term)) {
      const key = term.replace(/^\+/, '');
      if (seen.has(key)) continue;
      seen.add(key);
    }
    kept.push(term);
  }
  return kept.join(' + ');
}

/** Join base damage and modifiers without repeating the same information. */
export function combineDamageText(damage: string | null, modifiers: string | null): string | null {
  const base = normalizeDamageText(damage);
  const extra = normalizeDamageText(modifiers).replace(/^\+\s*/, '').trim();
  if (!base) return extra ? dedupeNumericTerms(extra) : null;
  if (!extra) return dedupeNumericTerms(base);
  // Some dnd5e effects expose the same term as both base damage and modifier.
  if (base === extra || base.endsWith(`+ ${extra}`)) return dedupeNumericTerms(base);
  return dedupeNumericTerms(`${base} + ${extra}`);
}

function damageTypeKeys(raw: any): string[] {
  if (raw instanceof Set) return [...raw].map((value) => String(value).toLowerCase());
  if (Array.isArray(raw)) return raw.map((value) => String(value).toLowerCase());
  return [];
}

function rangeUnits(system: any): string {
  return String(system?.range?.units ?? '').trim();
}

function distanceLabel(value: number, long: number, units: string): string | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const suffix = units ? ` ${units}` : '';
  return Number.isFinite(long) && long > value ? `${value}/${long}${suffix}` : `${value}${suffix}`;
}

/** Normal reach/attack range; thrown weapons use their melee reach here. */
function rangeLabel(system: any, thrown: boolean): string | null {
  const range = system?.range;
  if (!range) return null;
  if (typeof range !== 'object') return String(range);
  const units = rangeUnits(system);
  if (thrown) return distanceLabel(Number(range.reach), 0, units);
  return distanceLabel(Number(range.value), Number(range.long), units)
    ?? distanceLabel(Number(range.reach), 0, units);
}

/** The two distances of a thrown weapon, shown next to the `thr` property. */
function thrownRangeLabel(system: any): string | null {
  return distanceLabel(Number(system?.range?.value), Number(system?.range?.long), rangeUnits(system));
}

function firstAttackActivity(item: any): any {
  const activities = item?.system?.activities ?? [];
  return [...activities].find((entry: any) => !!entry && (!entry.type || entry.type === 'attack')) ?? null;
}

function abilityModifier(actor: any, key: string): number | null {
  const raw = actor?.system?.abilities?.[key]?.mod ?? actor?.system?.abilities?.[key]?.value;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function isRangedWeapon(item: any): boolean {
  const type = String(item?.system?.type?.value ?? '').toLowerCase();
  return firstAttackActivity(item)?.attack?.type?.value === 'ranged' || /r$|ranged|siege/.test(type);
}

function damageAbility(item: any, actor: any): string {
  const explicit = firstAttackActivity(item)?.attack?.ability;
  if (explicit && explicit !== 'none') return String(explicit);
  if (itemProperties(item).includes('fin')) {
    const str = abilityModifier(actor, 'str') ?? -Infinity;
    const dex = abilityModifier(actor, 'dex') ?? -Infinity;
    return dex > str ? 'dex' : 'str';
  }
  return isRangedWeapon(item) ? 'dex' : 'str';
}

function proficiencyBonus(actor: any): number | null {
  const candidates = [
    actor?.system?.attributes?.prof,
    actor?.system?.attributes?.proficiency,
    actor?.system?.prof
  ];
  for (const raw of candidates) {
    const value = Number(typeof raw === 'object' && raw !== null ? raw.value ?? raw.total ?? raw.mod : raw);
    if (Number.isFinite(value)) return value;
  }
  return null;
}

/** Clean up sign artifacts left by token replacement. */
function cleanFormula(text: string): string {
  return text
    .replace(/\+\s*-/g, '- ')
    .replace(/-\s*-/g, '+ ')
    .replace(/\+\s*\+/g, '+ ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function signedFormula(raw: any, item?: any, actor?: any): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return signed(raw);
  let text = replaceScaleTokens(String(raw).trim(), item, actor) ?? '';
  if (!text) return null;

  // Every dnd5e stat token is resolved from the real roll data. Unknown tokens
  // become 0 so the info panel never shows a raw `@token` to the user.
  if (text.includes('@')) {
    text = cleanFormula(text.replace(/@[\w.]+/g, (match) =>
      tokenReplacement(lookupTokenValue(match, item, actor)) ?? '0'));
  }

  if (/^[+-]?\d+(?:\.\d+)?$/.test(text)) return signed(Number(text));
  // Simple numeric expression like "3 + 2" or "4 - 1".
  if (/^[\d+\-()\s.]+$/.test(text)) {
    try {
      // eslint-disable-next-line no-new-func
      const value = Function(`"use strict"; return (${text});`)();
      if (typeof value === 'number' && Number.isFinite(value)) return signed(value);
    } catch { /* fall through */ }
  }
  return /^[+-]/.test(text) ? text : `+${text}`;
}

function resolveDamageText(raw: any, item?: any, actor?: any): string | null {
  if (typeof raw !== 'string') return raw ? String(raw) : null;
  const text = replaceScaleTokens(raw.trim(), item, actor) ?? '';
  if (!text) return null;
  if (!text.includes('@')) return cleanFormula(text);
  // Resolve every dnd5e stat token; never leave `@mod`-style text in the panel.
  return cleanFormula(text.replace(/@[\w.]+/g, (match) =>
    tokenReplacement(lookupTokenValue(match, item, actor)) ?? '0'));
}

function formulaIncludesMod(raw: any): boolean {
  const text = typeof raw === 'string'
    ? raw
    : String(raw?.formula ?? raw?.custom?.formula ?? raw?.bonus ?? '');
  return /@mod\b/i.test(text) || /@ability\.mod\b/i.test(text) || /@abilities\.[a-z]{3}\.mod\b/i.test(text);
}

/** Ability modifier and actor-wide damage bonus appended to the weapon die. */
function damageModifiers(item: any, actor: any, baseDamage: any = null): string | null {
  if (dnd5eItemType(item).toLowerCase() !== 'weapon') return null;
  const parts: string[] = [];
  // If the formula already embeds @mod, resolving it in the formula is enough.
  if (!formulaIncludesMod(baseDamage)) {
    const ability = damageAbility(item, actor);
    const modifier = abilityModifier(actor, ability);
    if (modifier !== null && modifier !== 0) parts.push(signed(modifier));
  }
  const kind = isRangedWeapon(item) ? 'rwak' : 'mwak';
  // v14/dnd5e 4+: rolls.damage.<kind>.bonus. Do NOT touch legacy bonuses.* (deprecated).
  const rolls = actor?.system?.rolls?.damage;
  const bonus = (rolls && typeof rolls === 'object')
    ? (rolls as any)?.[kind]?.bonus
    : undefined;
  const bonusLabel = signedFormula(bonus, item, actor);
  if (bonusLabel && bonusLabel !== '+0') parts.push(bonusLabel);
  return parts.length ? parts.join(' ') : null;
}

/** Everything the equipment-info panel needs, in pure data form. */
export function equippedInfo(item: any, actor: any): EquippedInfo | null {
  if (!item) return null;
  const system = item.system ?? {};
  const parts = Array.isArray(system.damage?.parts) ? system.damage.parts : [];
  const type = dnd5eItemType(item).toLowerCase();
  const baseDamage = system.damage?.base ?? parts[0];
  const properties = itemProperties(item);
  const thrown = type === 'weapon' && properties.includes('thr');
  return {
    name: String(item.name ?? ''),
    itemType: String(item.type ?? ''),
    rarity: String(system.rarity ?? item.rarity ?? ''),
    damage: type === 'weapon' ? (damageFormula(baseDamage, item, actor) ?? null) : null,
    damageTypes: type === 'weapon'
      ? damageTypeKeys(system.damage?.base?.types ?? (Array.isArray(parts[0]) ? parts[0][1] : null))
      : [],
    altDamage: type === 'weapon' ? damageFormula(system.damage?.versatile, item, actor) : null,
    damageModifiers: damageModifiers(item, actor, baseDamage),
    range: type === 'weapon' ? rangeLabel(system, thrown) : null,
    throwRange: thrown ? thrownRangeLabel(system) : null,
    mastery: type === 'weapon' ? (String(system.mastery ?? '') || null) : null,
    hasMastery: type === 'weapon' ? hasWeaponMastery(item, actor) : false,
    attunement: attunementState(item),
    properties
  };
}

/** dnd5e attack mode that matches how the module is holding this weapon. */
export function attackModeForItem(item: any, twoHandedFlag = false): 'oneHanded' | 'twoHanded' | null {
  const hands = weaponHands(item);
  if (!hands) return null;
  if (hands === 'two') return 'twoHanded';
  if (hands === 'versatile') return twoHandedFlag ? 'twoHanded' : 'oneHanded';
  return 'oneHanded';
}

/**
 * Mirror the holding mode into dnd5e's own per-activity attack-mode flag so a
 * subsequent attack/damage roll uses the versatile die automatically.
 */
export async function syncAttackMode(item: any, twoHandedFlag = false) {
  if (!item?.setFlag) return;
  const mode = attackModeForItem(item, twoHandedFlag);
  if (!mode) return;
  const validModes = new Set((item.system?.attackModes ?? []).map((option: any) => option?.value));
  const activities = item.system?.activities ?? [];
  for (const activity of activities) {
    if (!activity || (activity.type && activity.type !== 'attack') || !activity.id) continue;
    if (validModes.size && !validModes.has(mode)) continue;
    await item.setFlag('dnd5e', `last.${activity.id}.attackMode`, mode);
  }
}

type DescriptionKind = 'property' | 'mastery' | 'damageType' | 'damage' | 'versatileDamage';

const DESCRIPTIONS: Record<DescriptionKind, Record<string, string>> = {
  property: {
    ada: 'Ignora resistencias e inmunidades al daño de armas no mágicas.',
    amm: 'Necesita munición para realizar el ataque.',
    fin: 'Puedes usar Fuerza o Destreza para las tiradas de ataque y daño.',
    fir: 'Arma de fuego: requiere munición y sigue las reglas de armas de fuego.',
    foc: 'Puede servir como foco de conjuro.',
    gear: 'Equipo utilizable fuera del combate.',
    hvy: 'Con desventaja en ataques si eres Pequeño o Mediano.',
    lgt: 'Arma ligera: puedes empuñar otra arma ligera en la otra mano.',
    lod: 'Solo puedes disparar una vez por acción o reacción antes de recargar.',
    mgc: 'Arma mágica: supera resistencias al daño no mágico.',
    rch: 'Alcance: suma 10 pies a tu alcance cuerpo a cuerpo con esta arma.',
    rel: 'Requiere una acción para recargarla.',
    ret: 'Tras lanzarla, el arma vuelve mágicamente a tu mano.',
    sil: 'Arma de plata: ignora resistencias al daño de plata.',
    spc: 'Tiene una regla especial descrita en el objeto.',
    stealthDisadvantage: 'Impone desventaja en las tiradas de Sigilo mientras la llevas.',
    thr: 'Puedes lanzarla para hacer un ataque a distancia.',
    two: 'Requiere dos manos para empuñarla y atacar.',
    ver: 'Puede usarse con una o dos manos; a dos manos usa el dado versátil.',
    shl: 'Escudo: otorga +2 a la Clase de Armadura cuando está equipado.'
  },
  mastery: {
    cleave: 'Tras golpear a una criatura, puedes atacar a otra criatura adyacente.',
    graze: 'Si fallas el ataque, infliges daño de arma a la criatura.',
    nick: 'Tras atacar con esta arma, puedes hacer un ataque con arma ligera como acción de bonificación.',
    push: 'Tras golpear, puedes empujar al objetivo 5 pies directamente alejándolo de ti.',
    sap: 'El objetivo tiene desventaja en su próxima tirada de ataque.',
    slow: 'Reduce la velocidad del objetivo 10 pies hasta el final de tu próximo turno.',
    topple: 'Puedes derribar al objetivo tumbado si falla su salvación.',
    vex: 'Tu siguiente ataque contra el objetivo tiene ventaja.'
  },
  damageType: {
    acid: 'Daño ácido: disuelve materiales y afecta a criaturas vulnerables al ácido.',
    bludgeoning: 'Daño contundente: golpes, martillazos y caídas.',
    cold: 'Daño de frío: congela y ralentiza.',
    fire: 'Daño de fuego: quemaduras y calor intenso.',
    force: 'Daño de fuerza: energía mágica pura.',
    lightning: 'Daño de rayo: descargas eléctricas.',
    necrotic: 'Daño necrótico: energía de la no-muerte.',
    piercing: 'Daño perforante: puntas, flechas y dagas.',
    poison: 'Daño de veneno: toxinas y ponzoñas.',
    psychic: 'Daño psíquico: ataques mentales.',
    radiant: 'Daño radiante: luz sagrada y energía solar.',
    slashing: 'Daño cortante: hojas y garras.',
    thunder: 'Daño de trueno: ondas de sonido ensordecedoras.'
  },
  damage: {
    base: 'Daño base del arma. Con un arma versátil empuñada a dos manos, Foundry usa automáticamente el dado versátil.'
  },
  versatileDamage: {
    base: 'Dado que sustituye al daño base cuando empuñas el arma versátil con dos manos.'
  }
};

/** Spanish hover text for item properties, masteries and damage. */
export function infoDescription(kind: DescriptionKind, key = ''): string {
  const fallback: Record<DescriptionKind, string> = {
    property: 'Propiedad de dnd5e sin descripción adicional.',
    mastery: 'Maestría de dnd5e sin descripción adicional.',
    damageType: 'Tipo de daño de dnd5e.',
    damage: 'Daño del arma.',
    versatileDamage: 'Daño alternativo del arma.'
  };
  return DESCRIPTIONS[kind][key] ?? fallback[kind];
}

