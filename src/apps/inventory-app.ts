import { MODULE_ID } from '../constants';
import {
  EQUIPMENT_SLOTS,
  UNARMED_SET_ID,
  WEAPON_SET_IDS,
  captureWeaponSet,
  findItemLocation,
  getInventoryZone,
  MAIN_GRID_COLS,
  normalizePlacement,
  normalizeWeaponSets,
  removeItemFromInventory,
  zoneUsedCells,
  type WeaponSetId
} from '../data/grid-model';
import {
  getActorInventory,
  getItemGrid,
  getItemStack,
  isItemStackable,
  itemContainerId,
  setActorInventory
} from '../data/inventory-service';
import {
  attunementState,
  equippedInfo,
  infoDescription,
  isTwoHandedWeapon,
  syncAttackMode,
  weaponHands
} from '../data/dnd5e';
import { canEditInventory } from '../data/permissions';
import {
  EMPTY_FILTERS,
  SHORTCUTS,
  filterOptions,
  itemRarity,
  itemType,
  itemWeight,
  matchingItemIds,
  tooltipLines,
  type ItemFilters
} from '../data/ux';
import { containerPlaceholder, slotPlaceholder, zonePlaceholder } from '../data/placeholders';
import { isContainerItem } from '../data/containers';
import { isInventoryItem } from '../data/inventory-items';
import { UNARMED_FIST_SVG, isUnarmedStrikeItem } from '../data/unarmed';
import {
  COIN_KEYS,
  coinGridForAmount,
  coinImgForAmount,
  coinSummary,
  coinTotalCount,
  coinTotalGp,
  coinVirtualId,
  currencyAfterRemovingStack,
  isCoinVirtualId,
  normalizeCoinConfig,
  readActorCurrency,
  splitCoinStacks,
  type CoinConfigMap,
  type CoinKey
} from '../data/coins';
import { buildDnd5eItemContextOptions } from '../data/item-context-options';
import { playInventorySound } from '../utils/sound';
import { warn } from '../utils/logger';
import { withInventoryBatch } from '../utils/inventory-batch';
import { deleteItems, flushItemUpdates, mergeItemUpdate } from '../utils/item-updates';
import { pointToCell } from '../engine/grid-geometry';
import {
  createGridState,
  canPlace,
  itemIdAt,
  placeItem,
  removeItem,
  placeOrStack,
  findFirstAvailable,
  splitDragAmount,
  swapItems
} from '../engine/grid-engine';
import { sortZonePlacements, type SortableInventoryItem } from '../engine/inventory-sorter';

const CELL_SIZE = 34;
const TWO_HANDS_ICON = 'icons/skills/melee/hand-grip-staff-blue.webp';
let contextMenuSeq = 0;

function rarityClass(item: any) {
  const raw = String(item?.system?.rarity ?? item?.rarity ?? 'common');
  const slug = raw
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `arpginv-rarity--${slug || 'common'}`;
}

function actorWeight(actor: any) {
  let total = 0;
  for (const item of actor?.items ?? []) {
    if (isInventoryItem(item)) total += itemWeight(item);
  }
  return total;
}

function zoneWeight(actor: any, zone: any) {
  let total = 0;
  for (const id of Object.keys(zone?.placements ?? {})) {
    const item = actor?.items?.get?.(id);
    if (item) total += itemWeight(item);
  }
  return total;
}

function appendImage(parent: HTMLElement, item: any, rotated = false) {
  if (!item?.img) return;
  const img = document.createElement('img');
  img.className = 'arpginv-item__img';
  img.src = item.img;
  img.alt = item.name;
  if (rotated) {
    img.classList.add('arpginv-item__img--rotated');
    // Size the image with the item's base footprint before rotating. After the
    // 90° turn its visual box matches the swapped frame exactly, so the art
    // keeps the same scale/proportions it had in the unrotated position.
    const base = getItemGrid(item);
    img.style.setProperty('--arpginv-rotate-width', `${base.w * CELL_SIZE}px`);
    img.style.setProperty('--arpginv-rotate-height', `${base.h * CELL_SIZE}px`);
  }
  parent.appendChild(img);
}

function appendAttunement(parent: HTMLElement, item: any) {
  const state = attunementState(item);
  if (state === 'none') return;
  const badge = document.createElement('span');
  badge.className = `arpginv-attunement arpginv-attunement--${state}`;
  badge.textContent = state === 'attuned' ? 'A' : 'R';
  parent.appendChild(badge);
}

function appendStackBadge(parent: HTMLElement, item: any) {
  if (!isItemStackable(item)) return;
  const badge = document.createElement('span');
  badge.className = 'arpginv-item__stack';
  badge.textContent = `x${getItemStack(item).current}`;
  parent.appendChild(badge);
}

function itemTooltip(item: any, fallback = '') {
  const lines = tooltipLines(item);
  return lines.length ? lines.map((line) => `${line.label}: ${line.value}`).join(' · ') : fallback;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class InventoryApp extends foundry.applications.api.ApplicationV2 {
  actor: any;
  activeZone = 'main';
  weaponInfoSlot = 'mainhand';
  dragItemId: string | null = null;
  dragTabId: string | null = null;
  dragRotated = false;
  dragSource: any = null;
  dragSplit: 'half' | 'one' | null = null;
  contextMenu: any = null;
  contextMenuId = `arpg-inv-menu-${++contextMenuSeq}`;
  filters: ItemFilters = { ...EMPTY_FILTERS };
  _lastMouse: { x: number; y: number } | null = null;
  _dragKeyHandler: ((ev: KeyboardEvent) => void) | null = null;
  _uiKeyHandler: ((ev: KeyboardEvent) => void) | null = null;
  _tooltipEl: HTMLElement | null = null;
  _updateDragPreview: ((clientX: number, clientY: number) => void) | null = null;
  _dragHandled = false;
  _dragCanceled = false;
  _lastPointer: { x: number; y: number } | null = null;
  _dragPointerHandler: ((ev: DragEvent) => void) | null = null;
  _dragEndHandler: ((ev: DragEvent) => void) | null = null;
  _dragEndHandled = false;
  _weaponClick: { slot: string; itemId: string; x: number; y: number; moved: boolean } | null = null;

  constructor(options: any = {}) {
    super(options);
    this.actor = options.actor ?? null;
  }

  static DEFAULT_OPTIONS = {
    id: 'arpg-inventory-inventory',
    classes: ['arpg-inventory'],
    window: { title: 'ARPG Inventory', resizable: false },
    position: { width: 710, height: 620 }
  };

  get title() {
    return this.actor ? `ARPG Inventory - ${this.actor.name}` : 'ARPG Inventory';
  }

  get editable() {
    return canEditInventory(game?.user, this.actor);
  }

  _localize(key: string, fallback: string) {
    try {
      return game.i18n?.localize?.(key) || fallback;
    } catch (e) {
      return fallback;
    }
  }

  _themeClass() {
    const theme = game?.settings?.get?.(MODULE_ID, 'theme');
    return `arpginv-theme--${['light', 'dark', 'highContrast'].includes(theme) ? theme : 'light'}`;
  }

  /** Save with revision checking; reload on conflict instead of overwriting. */
  async _saveInventory(inv: any): Promise<boolean> {
    const result = await setActorInventory(this.actor, inv);
    if (result.applied) {
      Hooks.callAll('arpgInventory.inventorySaved', { actor: this.actor, inventory: inv, result, app: this });
      return true;
    }
    if (result.conflict) {
      ui?.notifications?.warn?.('Inventory changed elsewhere; reloaded your copy');
      Hooks.callAll('arpgInventory.inventorySaveConflict', { actor: this.actor, inventory: inv, result, app: this });
      this.render(true);
    }
    return false;
  }

  /** Zone that owns an item according to dnd5e's real container field. */
  _itemZoneId(item: any, inv: any) {
    const id = String(item?.id ?? '');
    const inTrash = !!(id && inv?.trash?.placements?.[id]);
    const inMain = !!(id && inv?.placements?.[id]);
    const inContainer = (inv?.containers ?? []).find((c: any) => !!c?.placements?.[id]);
    const inReal = inMain || !!inContainer;

    // If an item exists in both trash and a real zone (stale bug), real zone wins.
    if (inTrash && !inReal) return 'main';
    if (inContainer) return String(inContainer.id);
    if (inMain) return 'main';

    const owner = itemContainerId(item);
    if (!owner || owner === id) return 'main';
    const container = inv?.containers?.find(
      (zone: any) => String(zone.id) === owner && zone.available !== false
    );
    return container ? owner : 'main';
  }

  /** dnd5e fields supported by this Item document. */
  _supportsItemField(item: any, field: 'container' | 'equipped') {
    return item?.system?.[field] !== undefined || !!item?.system?.schema?.fields?.[field];
  }

  /** Collect a grid move on the Foundry item: unequipped and in the right zone. */
  _syncItemPlacement(item: any, zoneId: string, updates?: Map<string, any>) {
    if (!item || !this.editable) return;
    if (this._isCoinId(item?.id)) return;
    const changes: any = {};
    if (this._supportsItemField(item, 'equipped') && item.system.equipped === true) {
      changes['system.equipped'] = false;
    }
    if (this._supportsItemField(item, 'container')) {
      const containerId = zoneId === 'main' ? null : zoneId;
      if (itemContainerId(item) !== containerId) changes['system.container'] = containerId;
    }
    if (!Object.keys(changes).length) return;
    if (updates) mergeItemUpdate(updates, String(item.id), changes);
    else return item.update(changes);
  }

  /** Collect an equipment-slot change as a real dnd5e equipped item. */
  _syncItemEquipped(item: any, equipped: boolean, updates?: Map<string, any>) {
    if (!item || !this.editable) return;
    if (!this._supportsItemField(item, 'equipped')) return;
    const changes: any = { 'system.equipped': equipped };
    if (equipped && this._supportsItemField(item, 'container')) changes['system.container'] = null;
    if (equipped) void syncAttackMode(item, item.getFlag?.(MODULE_ID, 'twoHanded') === true);
    if (item.system.equipped === equipped && !changes['system.container']) return;
    if (updates) mergeItemUpdate(updates, String(item.id), changes);
    else return item.update(changes);
  }

  /** Does this weapon need both hands (including a versatile weapon set to 2H)? */
  _usesTwoHands(item: any) {
    if (!item || weaponHands(item) === null) return false;
    return isTwoHandedWeapon(item, item.getFlag?.(MODULE_ID, 'twoHanded') === true);
  }

  /** Slots to fill when an item is equipped through our UI. */
  _equipSlotsFor(item: any, slotId: string) {
    if (slotId === 'ammo') return ['ammo'];
    if (this._usesTwoHands(item)) return ['mainhand', 'offhand'];
    return [slotId];
  }

  /**
   * Assign equipment slots in memory. Returns items that lost a slot so the
   * caller can unequip them in Foundry after the flag was saved.
   */
  _assignEquipmentSlots(inv: any, itemId: string, slots: string[]) {
    const displaced = new Set<string>();
    for (const slot of slots) {
      const previous = inv.equipment?.[slot];
      if (previous && String(previous) !== String(itemId)) displaced.add(String(previous));
    }
    for (const slot of EQUIPMENT_SLOTS) {
      if (slots.includes(slot.id)) continue;
      if (String(inv.equipment?.[slot.id] ?? '') === String(itemId)) inv.equipment[slot.id] = null;
    }
    for (const slot of slots) inv.equipment[slot] = itemId;
    for (const id of displaced) {
      for (const slot of EQUIPMENT_SLOTS) {
        if (String(inv.equipment?.[slot.id] ?? '') === id) inv.equipment[slot.id] = null;
      }
      inv.placements[id] ??= null;
    }
    return [...displaced];
  }

  /** Switch a versatile weapon between one and two hands. */
  async _toggleTwoHanded(itemId: string) {
    if (!this.editable) return false;
    const item = this.actor?.items?.get?.(itemId);
    if (!item || weaponHands(item) !== 'versatile' || isUnarmedStrikeItem(item)) return false;
    const inv = getActorInventory(this.actor);
    const isMain = String(inv.equipment?.mainhand ?? '') === String(itemId);
    const isOff = String(inv.equipment?.offhand ?? '') === String(itemId);
    if (!isMain && !isOff) return false;
    const next = item.getFlag?.(MODULE_ID, 'twoHanded') !== true;
    await item.setFlag(MODULE_ID, 'twoHanded', next);
    await syncAttackMode(item, next);
    const slots = next ? ['mainhand', 'offhand'] : ['mainhand'];
    const displaced = this._assignEquipmentSlots(inv, itemId, slots);
    inv.weaponSets = normalizeWeaponSets(inv.weaponSets);
    if (inv.weaponSets.active !== UNARMED_SET_ID) {
      inv.weaponSets.sets[inv.weaponSets.active] = captureWeaponSet(inv.equipment);
    }
    // Displaced items (e.g. shield when going two-handed) go back to main bag.
    for (const id of displaced) {
      const displacedItem = this.actor?.items?.get?.(id);
      if (displacedItem && !this._placeInMainBag(inv, displacedItem)) {
        inv.placements[id] ??= null; // autoPlaceAll will try on render
      }
    }
    if (!(await this._saveInventory(inv))) return false;
    const updates = new Map<string, any>();
    for (const id of displaced) {
      const displacedItem = this.actor?.items?.get?.(id);
      this._syncItemEquipped(displacedItem, false, updates);
      if (String(inv.placements?.[id] ?? 'missing') !== 'missing') {
        this._syncItemPlacement(displacedItem, 'main', updates);
      }
    }
    await flushItemUpdates(this.actor, updates);
    this.render(true);
    return true;
  }

  /** First free main-grid cell for an item that just left an equipment slot. */
  _placeInMainBag(inv: any, item: any) {
    if (!inv || !item) return false;
    const state = this._buildEngineState(inv);
    const grid = this._effectiveGrid(item, false);
    const spot = findFirstAvailable(state, grid, false);
    if (!spot) return false;
    const token = { id: item.id, grid, stack: getItemStack(item), stackKey: item.name };
    const placed = placeItem(state, token, spot.x, spot.y, false);
    if (!placed) return false;
    inv.placements = placed.placements;
    return true;
  }

  /** Snapshot the current hands into the active loadout before leaving it. */
  _rememberWeaponSet(inv: any) {
    if (!inv) return null;
    inv.weaponSets = normalizeWeaponSets(inv.weaponSets);
    const active = inv.weaponSets.active;
    // Set III is maintained by syncUnarmedSet from the real item, never from
    // the (normally empty) dnd5e equipment slots.
    if (active !== UNARMED_SET_ID) inv.weaponSets.sets[active] = captureWeaponSet(inv.equipment);
    return inv.weaponSets;
  }

  /**
   * Switch the active weapon set. Hands from the previous set stay stored in
   * that set (unequipped), and the target set's saved weapons become equipped.
   */
  async _selectWeaponSet(setId: string) {
    const targetId: WeaponSetId | null = WEAPON_SET_IDS.includes(setId as WeaponSetId)
      ? (setId as WeaponSetId)
      : null;
    if (!this.editable || !targetId) return false;
    const inv = getActorInventory(this.actor);
    if (!inv) return false;
    const sets = this._rememberWeaponSet(inv);
    if (!sets || sets.active === targetId) return false;
    if (targetId === UNARMED_SET_ID && !sets.sets[UNARMED_SET_ID]?.mainhand) {
      ui.notifications?.warn(this._localize('ARPGINV.App.NoUnarmedItem', 'No se encontró un objeto "Unarmed Strike" en el inventario.'));
      return false;
    }
    const previous = sets.active;
    const target = { ...sets.sets[targetId] };
    if (target.offhand && target.offhand === target.mainhand) target.offhand = null;
    sets.active = targetId;
    return withInventoryBatch(() => this._applyWeaponSet(inv, previous, target));
  }

  /** Apply a loadout switch: unequip previous set, equip target set. */
  async _applyWeaponSet(inv: any, previousSet: WeaponSetId, target: any) {
    const desired = new Set<string>();
    for (const id of [target.mainhand, target.offhand]) {
      if (id) desired.add(String(id));
    }

    const previous = new Set<string>();
    for (const slot of ['mainhand', 'offhand'] as const) {
      const id = inv.equipment?.[slot];
      if (id && !desired.has(String(id))) previous.add(String(id));
    }
    // Also unequip any real hand weapon/unarmed item still equipped in dnd5e.
    // This keeps I/II/III transitions fluid even when other modules or a stale
    // item state left extra equipped weapons behind.
    for (const item of this.actor?.items ?? []) {
      if (!isInventoryItem(item) || item?.system?.equipped !== true) continue;
      const id = String(item.id);
      if (desired.has(id)) continue;
      const type = String(item?.type ?? '').toLowerCase();
      const isHandWeapon = type === 'weapon' || type === 'shield' || isUnarmedStrikeItem(item);
      if (isHandWeapon) previous.add(id);
    }
    // Previous set weapons stay stored in their set; just clear equipment slots.
    for (const slot of ['mainhand', 'offhand'] as const) inv.equipment[slot] = null;
    for (const id of previous) {
      // Real item reserved by the unarmed set must never fall back to the grid.
      // Keep out of grid; stored in a weapon set.
      inv.placements[id] = null;
    }

    // Equip target weapons in their saved hands.
    for (const slot of ['mainhand', 'offhand'] as const) {
      const id = target[slot] ? String(target[slot]) : null;
      if (!id) continue;
      const item = this.actor?.items?.get?.(id);
      if (!item) continue;
      removeItemFromInventory(inv, id);
      // Restore target set entry (removeItemFromInventory clears all set refs).
      inv.weaponSets.sets[inv.weaponSets.active][slot] = id;
      this._assignEquipmentSlots(inv, id, this._equipSlotsFor(item, slot));
    }

    if (!(await this._saveInventory(inv))) return false;

    const equipped = new Set<string>();
    for (const slot of ['mainhand', 'offhand'] as const) {
      const id = inv.equipment?.[slot];
      if (id) equipped.add(String(id));
    }
    const updates = new Map<string, any>();
    for (const id of previous) {
      if (equipped.has(id)) continue;
      this._syncItemEquipped(this.actor?.items?.get?.(id), false, updates);
    }
    for (const id of equipped) {
      this._syncItemEquipped(this.actor?.items?.get?.(id), true, updates);
    }
    await flushItemUpdates(this.actor, updates);

    this.weaponInfoSlot = 'mainhand';
    playInventorySound('equip');
    this.render(true);
    return true;
  }

  _configLabel(
    path: 'itemProperties' | 'weaponMasteries' | 'damageTypes' | 'itemRarity',
    key: string
  ) {
    try {
      const config = (game as any)?.dnd5e?.config;
      const entry = config?.[path]?.[key];
      if (typeof entry === 'string' && entry) return game.i18n?.localize?.(entry) || entry;
      if (entry?.label) return game.i18n?.localize?.(entry.label) || entry.label;
    } catch (e) {
      // Foundry/CONFIG may be absent in tests.
    }
    return key;
  }

  /** Short localized unit (ft, m, mi, km) used in range labels. */
  _unitLabel(unit: string) {
    const paths: Record<string, string> = {
      ft: 'DND5E.UNITS.DISTANCE.Foot.Abbreviation',
      m: 'DND5E.UNITS.DISTANCE.Meter.Abbreviation',
      mi: 'DND5E.UNITS.DISTANCE.Mile.Abbreviation',
      km: 'DND5E.UNITS.DISTANCE.Kilometer.Abbreviation'
    };
    const path = paths[unit];
    if (path) {
      try {
        return game.i18n?.localize?.(path) || unit;
      } catch (e) {
        return unit;
      }
    }
    return unit;
  }

  /** Replace a raw unit suffix with its translated abbreviation when possible. */
  _distanceLabel(label: string) {
    return label.replace(/\b(ft|m|mi|km)\b$/, (unit) => this._unitLabel(unit));
  }

  /** One labelled line in the equipment info panel. */
  _infoRow(parent: HTMLElement, label: string, value: string, extraClass = '', description = '') {
    const row = document.createElement('div');
    row.className = `arpginv-weapon-info__row ${extraClass}`.trim();
    const key = document.createElement('span');
    key.className = 'arpginv-weapon-info__key';
    key.textContent = label;
    const text = document.createElement('span');
    text.className = 'arpginv-weapon-info__value';
    text.textContent = value;
    text.title = description || value;
    row.append(key, text);
    parent.appendChild(row);
  }

  /** Labelled list; each entry carries its own hover description. */
  _infoList(
    parent: HTMLElement,
    label: string,
    entries: { label: string; description: string }[],
    extraClass = ''
  ) {
    const row = document.createElement('div');
    row.className = `arpginv-weapon-info__row arpginv-weapon-info__row--list ${extraClass}`.trim();
    const key = document.createElement('span');
    key.className = 'arpginv-weapon-info__key';
    key.textContent = label;
    const list = document.createElement('ul');
    list.className = 'arpginv-weapon-info__list';
    for (const entry of entries) {
      const item = document.createElement('li');
      item.textContent = entry.label;
      item.title = entry.description;
      list.appendChild(item);
    }
    row.append(key, list);
    parent.appendChild(row);
  }

  /** Tooltip for a loadout button: its label plus the weapons it holds. */
  _weaponSetTitle(setId: WeaponSetId, hands: any) {
    const label = this._localize(`ARPGINV.App.WeaponSet${setId}`, `Set de armas ${setId}`);
    if (setId === UNARMED_SET_ID) {
      const item = hands?.mainhand ? this.actor?.items?.get?.(String(hands.mainhand)) : null;
      return item?.name ? `${label}: ${item.name}` : label;
    }
    const names = [hands?.mainhand, hands?.offhand]
      .filter((id: any): id is string => typeof id === 'string' && !!id)
      .map((id: string) => this.actor?.items?.get?.(id)?.name)
      .filter((name: any): name is string => typeof name === 'string' && !!name);
    return names.length ? `${label}: ${names.join(' + ')}` : label;
  }

  /** Rebuild the single compact info panel for the selected weapon slot. */
  _updateWeaponInfo(inv: any = getActorInventory(this.actor), root?: HTMLElement) {
    root ??= this.element as HTMLElement | undefined;
    const panel = root?.querySelector('.arpginv-weapon-info') as HTMLElement | null;
    if (!panel) return;
    const slotId = this.weaponInfoSlot;
    const itemId = inv?.equipment?.[slotId];
    const item = itemId ? this.actor?.items?.get?.(itemId) : null;
    root?.querySelectorAll('.arpginv-weapon-bar .arpginv-slot[data-slot]')
      .forEach((el) => (el as HTMLElement).classList.toggle(
        'arpginv-weapon-slot--active',
        (el as HTMLElement).dataset.slot === slotId
      ));

    const info = equippedInfo(item, this.actor);
    panel.replaceChildren();
    panel.className = `arpginv-weapon-info${item ? ` ${rarityClass(item)}` : ''}`;
    panel.title = item ? itemTooltip(item, info?.name ?? '') : '';
    if (!info) {
      panel.textContent = '—';
      return;
    }

    const name = document.createElement('div');
    name.className = 'arpginv-weapon-info__name';
    name.textContent = info.name;
    name.title = info.name;
    panel.appendChild(name);

    // Ordered as: identity, attack, damage, defence, traits, requirements.
    if (info.rarity) {
      this._infoRow(panel, 'Rareza', this._configLabel('itemRarity', info.rarity));
    }

    const twoHanded = this._usesTwoHands(item);
    const damage = twoHanded && info.altDamage ? info.altDamage : info.damage;
    if (damage) {
      const damageValue = info.damageModifiers ? `${damage} ${info.damageModifiers}` : damage;
      this._infoRow(
        panel,
        twoHanded && info.altDamage ? 'Daño (2 manos)' : 'Daño',
        damageValue,
        'arpginv-weapon-info__damage',
        infoDescription(twoHanded && info.altDamage ? 'versatileDamage' : 'damage', 'base')
      );
    }
    if (info.damageTypes.length) {
      this._infoList(panel, 'Tipo de daño', info.damageTypes.map((key) => ({
        label: this._configLabel('damageTypes', key),
        description: infoDescription('damageType', key)
      })), 'arpginv-weapon-info__props');
    }
    if (info.range) this._infoRow(panel, 'Alcance', this._distanceLabel(info.range));
    if (info.mastery) {
      this._infoRow(
        panel,
        'Maestría',
        this._configLabel('weaponMasteries', info.mastery),
        `arpginv-weapon-info__mastery${info.hasMastery ? ' arpginv-weapon-info__mastery--active' : ''}`,
        infoDescription('mastery', info.mastery)
      );
    }
    if (info.attunement !== 'none') {
      this._infoRow(panel, 'Sintonía', info.attunement === 'attuned' ? 'Sintonizado' : 'Requerida');
    }
    if (info.properties.length) {
      this._infoList(panel, 'Propiedades', info.properties.map((key) => {
        const label = this._configLabel('itemProperties', key);
        return {
          label: key === 'thr' && info.throwRange
            ? `${label} ${this._distanceLabel(info.throwRange)}`
            : label,
          description: infoDescription('property', key)
        };
      }), 'arpginv-weapon-info__props');
    }
  }

  /** Collect a merged/split stack update to be flushed in one batch. */
  _persistStack(targetId: string, placements: any, updates?: Map<string, any>) {
    if (!this.editable) return;
    const targetItem = this.actor.items.get(targetId);
    if (!targetItem) return;
    const stack = placements[targetId]?.stack ?? { current: 1, max: 1 };
    const changes = {
      'system.quantity': stack.current,
      [`flags.${MODULE_ID}.stack`]: { current: stack.current, max: stack.max }
    };
    if (updates) mergeItemUpdate(updates, targetId, changes);
    else return targetItem.update(changes);
  }

  /**
   * Every configured zone is exposed so empty placeholders stay visible, but
   * only zones backed by an actor item are marked available.
   */
  _zoneDefs(inv: any = getActorInventory(this.actor)) {
    if (!inv) return [];
    const defs = [{
      id: 'main',
      name: this._localize('ARPGINV.App.ZoneMain', 'Main'),
      zone: inv,
      available: true,
      icon: zonePlaceholder('main')
    }];
    for (const container of inv.containers ?? []) {
      const item = this.actor?.items?.get?.(container.id);
      const available = container.available !== false && !!item;
      defs.push({
        id: container.id,
        name: container.name,
        zone: container,
        available,
        icon: item?.img || containerPlaceholder(container.name)
      });
    }
    if (inv.trash) {
      defs.push({
        id: 'trash',
        name: this._localize('ARPGINV.App.TrashZone', 'Trash'),
        zone: inv.trash,
        available: true,
        icon: 'icons/svg/trash.svg'
      });
    }
    return defs;
  }

  _availableZoneDefs(inv?: any) {
    return this._zoneDefs(inv).filter((zone) => zone.available);
  }

  _warnUnavailableContainer(zone: any) {
    const template = this._localize(
      'ARPGINV.App.NeedContainer',
      'Necesitas un contenedor para usar {name}'
    );
    ui.notifications?.warn?.(template.replace('{name}', zone?.name ?? ''));
    playInventorySound('invalid');
  }

  /** Effective (already swapped) dimensions for an item in the current drag state. */
  _effectiveGrid(item: any, rotated = false) {
    if (this._isCoinId(item?.id) || this._isCoinId(item)) {
      const id = typeof item === 'string' ? item : item?.id;
      const coin = this._coinTokens().find((c: any) => c.id === id);
      const g = coin?.grid ?? { w: 1, h: 1, rotatable: true };
      const swap = !!rotated && g.rotatable;
      return { w: swap ? g.h : g.w, h: swap ? g.w : g.h, rotatable: g.rotatable };
    }
    const base = getItemGrid(item);
    const swap = !!rotated && base.rotatable;
    return {
      w: swap ? base.h : base.w,
      h: swap ? base.w : base.h,
      rotatable: base.rotatable
    };
  }

  _normalizePlacement(itemId: string, zone: any) {
    const raw = zone?.placements?.[itemId];
    if (!raw) return null;
    const item = this.actor?.items?.get?.(itemId);
    return normalizePlacement(
      raw,
      item ? getItemGrid(item) : {},
      zone.capacity.cols,
      zone.capacity.rows
    );
  }

  _coinConfig(): CoinConfigMap {
    try { return normalizeCoinConfig((game as any).settings?.get?.(MODULE_ID, 'coinConfig')); }
    catch (_e) { return normalizeCoinConfig(null); }
  }

  _coinTokens() {
    const cfg = this._coinConfig();
    const currency = readActorCurrency(this.actor);
    const tokens: any[] = [];
    for (const key of COIN_KEYS) {
      const c = cfg[key];
      const amount = Number(currency[key] ?? 0) || 0;
      if (!c?.enabled || amount <= 0) continue;
      const chunks = splitCoinStacks(amount, c.stackMax);
      chunks.forEach((chunk, index) => {
        const grid = coinGridForAmount(c, chunk);
        const img = coinImgForAmount(c, chunk);
        tokens.push({
          id: coinVirtualId(key, index),
          key,
          index,
          name: c.name,
          img,
          amount: chunk,
          grid: { w: grid.w, h: grid.h, rotatable: true },
          stack: { current: chunk, max: c.stackMax }
        });
      });
    }
    return tokens;
  }

  _coinTooltipLines(coin: any): Array<{ label: string; value: string; rarity?: string }> {
    const cfg = this._coinConfig()[coin.key];
    const t = (key: string, fallback: string) => this._localize(`ARPGINV.Coins.${key}`, fallback);
    const total = readActorCurrency(this.actor)[coin.key] ?? 0;
    return [
      { label: t('InfoDenomination', 'Moneda'), value: coin.name },
      // The stack badge already shows the chunk; the tooltip shows the real
      // currency amount once, so both numbers are never repeated.
      { label: t('InfoAmount', 'Cantidad'), value: String(total) },
      {
        label: t('InfoStacks', 'Pilas'),
        value: String(splitCoinStacks(total, cfg.stackMax).length)
      },
      { label: t('InfoMaxPerStack', 'Máx. por pila'), value: String(cfg.stackMax) },
      { label: t('InfoSize', 'Tamaño'), value: `${coin.grid.w}×${coin.grid.h}` }
    ];
  }

  _isCoinId(id: any) { return isCoinVirtualId(id); }

  _normalizeCoinPlacement(itemId: string, zone: any, token: any) {
    const raw = zone?.placements?.[itemId];
    if (!raw) return null;
    return normalizePlacement(raw, token.grid, zone.capacity.cols, zone.capacity.rows);
  }

  _buildMainEngineState(inv: any) {
    let state = createGridState(inv.capacity.cols, inv.capacity.rows, inv.capacity?.spaces);
    const coins = this._coinTokens();
    for (const itemId of Object.keys(inv.placements ?? {})) {
      if (this._isCoinId(itemId)) continue;
      const p = this._normalizePlacement(itemId, inv);
      const item = this.actor?.items?.get?.(itemId);
      if (!p || !item) { inv.placements[itemId] = null; continue; }
      const stack = this._zoneStack(item, inv);
      const token = { id: itemId, grid: { w: p.w, h: p.h, rotatable: getItemGrid(item).rotatable }, stack, stackKey: p.stackKey ?? item.name };
      const placed = placeItem(state, token, p.x, p.y, false);
      if (placed) { state = placed; state.placements[itemId].rotated = p.rotated === true; }
      else inv.placements[itemId] = null;
    }
    for (const coin of coins) {
      const p = this._normalizeCoinPlacement(coin.id, inv, coin);
      const rotated = p?.rotated === true;
      const token = { id: coin.id, grid: coin.grid, stack: coin.stack, stackKey: `coin:${coin.key}:${coin.index ?? 0}` };
      let placed: any = null;
      if (p && canPlace(state, coin.grid, p.x, p.y, rotated)) {
        placed = placeItem(state, token, p.x, p.y, rotated);
      }
      if (!placed) {
        const spot = findFirstAvailable(state, coin.grid, rotated)
          ?? (rotated ? findFirstAvailable(state, coin.grid, false) : null);
        if (spot) placed = placeItem(state, token, spot.x, spot.y, rotated && canPlace(state, coin.grid, spot.x, spot.y, rotated));
      }
      if (placed) {
        state = placed;
        const saved = placed.placements[coin.id];
        inv.placements[coin.id] = {
          x: saved.x, y: saved.y, w: saved.w, h: saved.h,
          rotated: saved.rotated === true,
          stackKey: `coin:${coin.key}:${coin.index ?? 0}`,
          stack: coin.stack
        };
      } else {
        inv.placements[coin.id] = null;
      }
    }
    const active = new Set(coins.map((c: any) => c.id));
    for (const id of Object.keys(inv.placements ?? {})) {
      if (this._isCoinId(id) && !active.has(id)) delete inv.placements[id];
    }
    return state;
  }

  /** Build an engine state for one zone and repair invalid placements in memory. */
  _buildEngineState(zone: any) {
    // Main/root zone uses coin-aware state.
    if (zone && Array.isArray((zone as any).containers) && zone.capacity && zone.placements) {
      return this._buildMainEngineState(zone);
    }
    let state = createGridState(zone.capacity.cols, zone.capacity.rows, zone.capacity?.spaces);
    for (const itemId of Object.keys(zone.placements ?? {})) {
      if (this._isCoinId(itemId)) { delete zone.placements[itemId]; continue; }
      const p = this._normalizePlacement(itemId, zone);
      if (!p) continue;
      const item = this.actor?.items?.get?.(itemId);
      const token = {
        id: itemId,
        grid: { w: p.w, h: p.h, rotatable: true },
        stack: p.stack ?? { current: 1, max: 1 },
        stackKey: p.stackKey ?? item?.name ?? itemId
      };
      const placed = placeItem(state, token, p.x, p.y, false);
      if (placed) {
        state = placed;
        state.placements[itemId].rotated = p.rotated === true;
      } else {
        zone.placements[itemId] = null;
      }
    }
    return state;
  }

  /** Count containers cap a stack at their declared capacity (20 arrows, etc.). */
  _zoneStack(item: any, zone: any) {
    const stack = getItemStack(item);
    const maxCount = Number(zone?.capacity?.maxCount);
    if (zone?.capacity?.mode !== 'count' || !Number.isFinite(maxCount) || maxCount < 1) return stack;
    return { current: Math.min(stack.current, maxCount), max: Math.min(stack.max, maxCount) };
  }

  /** Exchange positions when a bag is dropped onto another bag in the same zone. */
  _bagSwap(state: any, zone: any, draggedId: string, targetId: string, grid: any, stack: any) {
    if (!targetId || targetId === draggedId || !zone?.placements?.[draggedId]) return null;
    const dragged = this.actor?.items?.get?.(draggedId);
    const target = this.actor?.items?.get?.(targetId);
    if (!isContainerItem(dragged) || !isContainerItem(target)) return null;
    return swapItems(state, draggedId, targetId, {
      grid,
      rotated: this.dragRotated,
      stack,
      stackKey: dragged?.name ?? draggedId
    });
  }

  /** Reorder container tabs by dragging one tab onto another. */
  async _reorderContainerTab(draggedId: string, targetId: string) {
    if (!this.editable || !draggedId || draggedId === targetId) return false;
    if (draggedId === 'main' || targetId === 'main') return false;
    const inv = getActorInventory(this.actor);
    const ids = (inv.containers ?? []).map((c: any) => String(c.id));
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return false;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    inv.containerOrder = ids;
    if (!(await this._saveInventory(inv))) return false;
    playInventorySound('place');
    this.render(true);
    return true;
  }

  async _autoPlaceAll(inv: any) {
    if (!this.editable) return;
    const items = [...(this.actor?.items ?? [])].filter(isInventoryItem);
    const zones = this._availableZoneDefs(inv).map((def) => ({ id: def.id, zone: def.zone }));
    const states = new Map<string, any>();
    for (const z of zones) states.set(z.id, this._buildEngineState(z.zone));

    let changed = false;
    // Items left in a container the actor no longer owns are unreachable;
    // release them so the normal placement pass returns them to a usable zone.
    for (const container of inv.containers ?? []) {
      if (container.available !== false) continue;
      for (const itemId of Object.keys(container.placements ?? {})) {
        if (container.placements[itemId]) {
          container.placements[itemId] = null;
          changed = true;
        }
      }
    }
    for (const item of items) {
      if (findItemLocation(inv, item.id)) continue;
      const requiredZone = this._itemZoneId(item, inv);
      const grid = this._effectiveGrid(item, false);
      const stack = getItemStack(item);
      const token = { id: item.id, grid, stack, stackKey: item.name };
      for (const z of zones) {
        // Never auto-place an item outside the container Foundry says holds it.
        if (z.id !== requiredZone) continue;
        if (z.zone.capacity.mode === 'count' && stack.current > z.zone.capacity.maxCount) continue;
        const spot = findFirstAvailable(states.get(z.id), grid, false);
        if (!spot) continue;
        const placed = placeItem(states.get(z.id), token, spot.x, spot.y, false);
        if (!placed) continue;
        z.zone.placements[item.id] = placed.placements[item.id];
        states.set(z.id, placed);
        changed = true;
        break;
      }
    }
    if (changed) await this._saveInventory(inv);
  }

  /**
   * Re-pack the active zone (or every available zone with Shift). Items stay
   * in their real Foundry container; if any zone cannot fit every object,
   * nothing is written.
   */
  async _sortActiveZone(allZones = false) {
    if (!this.editable) return false;
    const inv = getActorInventory(this.actor);
    const zoneIds = allZones
      ? this._availableZoneDefs(inv).map((def) => def.id)
      : [this.activeZone];
    const pending: Array<{ zone: any; placements: any }> = [];

    for (const zoneId of zoneIds) {
      const zone = getInventoryZone(inv, zoneId);
      if (!zone) continue;
      const items: SortableInventoryItem[] = [];
      for (const itemId of Object.keys(zone.placements ?? {})) {
        if (!zone.placements[itemId]) continue;
        if (this._isCoinId(itemId)) continue; // coins are auto-placed by amount/size
        const item = this.actor?.items?.get?.(itemId);
        if (!item || !isInventoryItem(item)) continue;
        const placement = this._normalizePlacement(itemId, zone);
        if (!placement) continue;
        items.push({
          id: itemId,
          name: String(item.name ?? ''),
          category: itemType(item),
          rarity: itemRarity(item),
          grid: getItemGrid(item),
          stack: this._zoneStack(item, zone),
          stackKey: placement.stackKey ?? item.name,
          preferredRotated: placement.rotated === true
        });
      }
      const placements = sortZonePlacements(items, zone.capacity.cols, zone.capacity.rows, zone.capacity?.spaces);
      if (!placements) {
        ui.notifications?.warn?.(this._localize(
          'ARPGINV.App.CannotSort',
          'No se pudo organizar la zona sin dejar objetos fuera. No se hicieron cambios.'
        ));
        playInventorySound('invalid');
        return false;
      }
      pending.push({ zone, placements });
    }

    for (const entry of pending) entry.zone.placements = entry.placements;
    if (!(await this._saveInventory(inv))) return false;
    playInventorySound('place');
    this.render(true);
    return true;
  }

  // ---- M7: filters, tooltips, shortcuts ------------------------------------

  _hasActiveFilters() {
    return !!(this.filters.query || this.filters.type || this.filters.rarity);
  }

  _applyFilters(root?: HTMLElement) {
    const scope: ParentNode = root ?? this.element ?? document;
    const active = this._hasActiveFilters();
    const matches = new Set(matchingItemIds(
      [...(this.actor?.items ?? [])].filter(isInventoryItem),
      this.filters
    ));
    let total = 0;
    let shown = 0;
    scope.querySelectorAll<HTMLElement>('.arpginv-item, .arpginv-slot[data-item-id]').forEach((el) => {
      const ok = matches.has(el.dataset.itemId ?? '');
      el.classList.toggle('arpginv-filtered-out', active && !ok);
      el.classList.toggle('arpginv-filtered-match', active && ok);
      el.tabIndex = ok ? 0 : -1;
      if (el.classList.contains('arpginv-item')) {
        total += 1;
        if (ok) shown += 1;
      }
    });
    const count = scope.querySelector<HTMLElement>('.arpginv-filter-count');
    if (count) {
      count.textContent = `${this._localize('ARPGINV.App.Results', 'Results')} ${shown}/${total}`;
    }
  }

  _buildHelpPanel() {
    const panel = document.createElement('div');
    panel.className = 'arpginv-help';
    panel.hidden = true;
    panel.setAttribute('role', 'note');
    for (const shortcut of SHORTCUTS) {
      const row = document.createElement('div');
      row.className = 'arpginv-help__row';
      const key = document.createElement('kbd');
      key.textContent = shortcut.keys;
      const action = document.createElement('span');
      action.textContent = shortcut.action;
      row.append(key, action);
      panel.appendChild(row);
    }
    return panel;
  }

  _buildFilterBar() {
    const wrapper = document.createElement('div');
    wrapper.className = 'arpginv-ux';

    const bar = document.createElement('div');
    bar.className = 'arpginv-filterbar';

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'arpginv-filter-search';
    search.placeholder = this._localize('ARPGINV.App.Search', 'Search items...');
    search.setAttribute('aria-label', search.placeholder);
    search.value = this.filters.query;
    search.addEventListener('input', () => {
      this.filters.query = search.value;
      this._applyFilters();
    });

    const sortBtn = document.createElement('button');
    sortBtn.type = 'button';
    sortBtn.className = 'arpginv-sort-toggle';
    sortBtn.textContent = this._localize('ARPGINV.App.Sort', 'Ordenar');
    sortBtn.title = this._localize(
      'ARPGINV.App.SortHint',
      'Organiza automáticamente esta zona por categoría y tamaño (Shift: todas las zonas)'
    );
    sortBtn.setAttribute('aria-label', sortBtn.title);
    sortBtn.disabled = !this.editable;
    sortBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      void this._sortActiveZone(ev.shiftKey === true);
    });

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'arpginv-filter-toggle';
    toggle.textContent = this._localize('ARPGINV.App.Filters', 'Filters');
    toggle.setAttribute('aria-expanded', 'false');

    const count = document.createElement('span');
    count.className = 'arpginv-filter-count';

    const helpBtn = document.createElement('button');
    helpBtn.type = 'button';
    helpBtn.className = 'arpginv-help-toggle';
    helpBtn.textContent = '?';
    helpBtn.title = this._localize('ARPGINV.App.Help', 'Shortcuts');
    helpBtn.setAttribute('aria-label', helpBtn.title);
    helpBtn.setAttribute('aria-expanded', 'false');

    const panel = document.createElement('div');
    panel.className = 'arpginv-filterpanel';
    panel.hidden = true;

    const items = [...(this.actor?.items ?? [])].filter(isInventoryItem);
    const makeSelect = (
      className: string,
      allLabel: string,
      options: Array<{ value: string; label: string }>,
      value: string,
      onChange: (next: string) => void
    ) => {
      const select = document.createElement('select');
      select.className = `arpginv-filter-select ${className}`;
      select.setAttribute('aria-label', allLabel);
      const all = document.createElement('option');
      all.value = '';
      all.textContent = allLabel;
      select.appendChild(all);
      for (const option of options) {
        const opt = document.createElement('option');
        opt.value = option.value;
        opt.textContent = option.label;
        select.appendChild(opt);
      }
      select.value = value;
      select.addEventListener('change', () => onChange(select.value));
      return select;
    };

    const asOptions = (values: string[]) => values.map((value) => ({ value, label: value }));
    const typeSelect = makeSelect(
      'arpginv-filter-type',
      this._localize('ARPGINV.App.AllTypes', 'All types'),
      asOptions(filterOptions(items, 'type')),
      this.filters.type,
      (next) => { this.filters.type = next; this._applyFilters(); }
    );
    const raritySelect = makeSelect(
      'arpginv-filter-rarity',
      this._localize('ARPGINV.App.AllRarities', 'All rarities'),
      asOptions(filterOptions(items, 'rarity')),
      this.filters.rarity,
      (next) => { this.filters.rarity = next; this._applyFilters(); }
    );
    const zoneSelect = makeSelect(
      'arpginv-filter-zone',
      this._localize('ARPGINV.App.AllZones', 'All zones'),
      this._availableZoneDefs().map((zone) => ({ value: zone.id, label: zone.name })),
      this.activeZone,
      (next) => this._switchZone(next || 'main')
    );
    panel.append(typeSelect, raritySelect, zoneSelect);

    const help = this._buildHelpPanel();
    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    helpBtn.addEventListener('click', () => {
      help.hidden = !help.hidden;
      helpBtn.setAttribute('aria-expanded', String(!help.hidden));
    });

    bar.append(search, sortBtn, toggle, count, helpBtn);
    wrapper.append(bar, panel, help);
    return wrapper;
  }

  _showTooltip(target: HTMLElement) {
    const itemId = target.dataset.itemId;
    const coin = this._isCoinId(itemId)
      ? this._coinTokens().find((c: any) => c.id === itemId)
      : null;
    const item = coin ? null : (itemId ? this.actor?.items?.get?.(itemId) : null);
    const lines = coin ? this._coinTooltipLines(coin) : tooltipLines(item);
    if (!lines.length) return;
    let tip = this._tooltipEl;
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'arpginv-tooltip';
      tip.setAttribute('role', 'tooltip');
      document.body.appendChild(tip);
      this._tooltipEl = tip;
    }
    tip.replaceChildren(...lines.map((line) => {
      const row = document.createElement('div');
      row.className = 'arpginv-tooltip__row';
      const label = document.createElement('span');
      label.className = 'arpginv-tooltip__label';
      label.textContent = line.label;
      const value = document.createElement('span');
      value.textContent = line.value;
      if (line.rarity) value.className = `arpginv-tooltip__rarity arpginv-tooltip__rarity--${line.rarity}`;
      row.append(label, value);
      return row;
    }));
    tip.classList.add('visible');
    const rect = target.getBoundingClientRect();
    const left = Math.min(window.innerWidth - tip.offsetWidth - 8, rect.right + 8);
    const top = Math.min(window.innerHeight - tip.offsetHeight - 8, rect.top);
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  }

  _hideTooltip() {
    this._tooltipEl?.classList.remove('visible');
  }

  /** Double-click opens the real Foundry item sheet. */
  async _openItemSheet(itemId?: string) {
    if (!itemId) return;
    const item = this.actor?.items?.get?.(itemId);
    if (!item) return;
    this._hideTooltip();
    try {
      item.sheet?.render?.(true);
    } catch (e) {
      warn('Could not open item sheet', e);
    }
  }

  /**
   * A plain click on a weapon slot should feel like clicking the weapon in the
   * character sheet: use the normal Foundry/dnd5e workflow. We try the generic
   * item APIs in order and let the system decide (attack dialog, Midi-QOL,
   * activity choice, etc.). No module-specific branching.
   */
  async _useWeaponItem(itemId: string | null | undefined, sourceEvent?: MouseEvent) {
    if (!itemId) return false;
    const item = this.actor?.items?.get?.(itemId);
    if (!item || !isInventoryItem(item)) return false;
    const event = sourceEvent ?? new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      view: window
    });

    const candidates: Array<() => unknown> = [
      () => item.use?.({ event, legacy: false }),
      () => item.use?.({}, { event }),
      () => item.use?.({ event }),
      () => item.roll?.({ event }),
      () => item.rollAttack?.({ event }),
      () => item.sheet?.render?.(true)
    ];

    for (const run of candidates) {
      try {
        const result = run();
        if (result && typeof (result as Promise<unknown>).then === 'function') {
          await (result as Promise<unknown>);
        }
        // `false` means the system explicitly refused the action; keep trying.
        if (result !== false) return true;
      } catch (e) {
        warn('Weapon use attempt failed, trying next handler', e);
      }
    }
    return false;
  }

  /**
   * Right-click menu filled with dnd5e's own Item options (View, Edit, Equip,
   * Favorite, ...), so an item here behaves exactly like one in its sheet.
   */
  _buildContextMenu(_root?: HTMLElement) {
    // Bind once to a stable container. Rebinding a fresh root on every render
    // leaves stale `context` classes and can call close() on an instance that
    // was never rendered (`this.#element` undefined in Foundry's ContextMenu).
    if (this.contextMenu) return;
    const ContextMenu = (globalThis as any)?.dnd5e?.applications?.ContextMenu5e
      ?? (foundry as any)?.applications?.ux?.ContextMenu;
    if (typeof ContextMenu !== 'function') return;
    this.contextMenu = new ContextMenu(document.body,
      `[data-arpg-menu-root="${this.contextMenuId}"] [data-item-id]`, [], {
        onOpen: (target: HTMLElement) => this._onContextMenuOpen(target),
        onClose: (target: HTMLElement) => target?.classList?.remove?.('context'),
        jQuery: false,
        fixed: true
      });
  }

  /** dnd5e refreshes `ui.context.menuItems` from an `onOpen` callback. */
  _onContextMenuOpen(target: HTMLElement) {
    const itemId = (target?.closest?.('[data-item-id]') as HTMLElement | null)?.dataset?.itemId;
    if (this._isCoinId(itemId)) {
      const coin = this._coinTokens().find((c: any) => c.id === itemId);
      if (!coin) return;
      const t = (key: string, fallback: string) => this._localize(`ARPGINV.Coins.${key}`, fallback);
      ui.context.menuItems = [
        {
          name: 'arpg-coin-info',
          icon: '<i class="fa-solid fa-circle-info"></i>',
          label: t('ContextInfo', 'Información de monedas'),
          group: 'info',
          callback: () => this._showCoinInfo(),
          onClick: () => this._showCoinInfo()
        },
        {
          name: 'arpg-coin-rotate',
          icon: '<i class="fa-solid fa-rotate-right"></i>',
          label: t('ContextRotate', 'Rotar pila'),
          group: 'action',
          condition: () => this.editable,
          visible: () => this.editable,
          callback: () => void this._rotateCoinStack(String(itemId)),
          onClick: () => void this._rotateCoinStack(String(itemId))
        },
        {
          name: 'arpg-coin-delete',
          icon: '<i class="fa-solid fa-trash"></i>',
          label: t('ContextDelete', 'Eliminar pila'),
          group: 'action',
          condition: () => this.editable,
          visible: () => this.editable,
          callback: () => void this._deleteCoinStack(String(itemId)),
          onClick: () => void this._deleteCoinStack(String(itemId))
        }
      ];
      return;
    }
    const item = this.actor?.items?.get?.(itemId);
    let options: any[] = [];
    try {
      if (!item) return;
      options = buildDnd5eItemContextOptions(this.actor, item, target)
        ?? this._fallbackContextOptions(item);
      // Add ARPG rotate option for items placed in a grid zone.
      try {
        const inv = getActorInventory(this.actor);
        const loc = itemId ? findItemLocation(inv, itemId) : null;
        const inGrid = !!loc && (loc.kind === 'main' || loc.kind === 'container');
        if (inGrid && getItemGrid(item).rotatable) {
          const rotateOption: any = {
            name: 'arpg-rotate',
            icon: '<i class="fa-solid fa-rotate-right"></i>',
            label: this._localize('ARPGINV.App.ContextRotate', 'Rotar'),
            group: 'action',
            condition: () => this.editable && item.isOwner !== false,
            visible: () => this.editable && item.isOwner !== false,
            callback: () => void this._rotateContextItem(itemId),
            onClick: () => void this._rotateContextItem(itemId)
          };
          const openIdx = options.findIndex((o) => /open|view|sheet/i.test(String(o?.name ?? o?.label ?? '')));
          options.splice(openIdx >= 0 ? openIdx + 1 : 0, 0, rotateOption);
        }
      } catch (_e) { /* ignore rotate option injection failures */ }
      // Same order as dnd5e so modules can also replace the array wholesale.
      ui.context.menuItems = options;
      Hooks.callAll?.('dnd5e.getItemContextOptions', item, options);
      options = ui.context.menuItems ?? options;
    } catch (e) {
      // Never let an option-builder error abort Foundry's render: that would
      // leave ui.context pointing at a menu with no element and break the next
      // right-click with `#element.remove()`.
      warn('Could not build item context options', e);
      if (item) options = this._fallbackContextOptions(item);
    }
    ui.context.menuItems = options;
  }

  /** Used only when the dnd5e inventory component is unavailable. */
  _fallbackContextOptions(item: any): any[] {
    const t = (key: string, fallback: string) => this._localize(`ARPGINV.App.${key}`, fallback);
    const idOf = (_event: any, target: HTMLElement) =>
      (target?.closest?.('[data-item-id]') as HTMLElement | null)?.dataset?.itemId;
    const inv = getActorInventory(this.actor);
    const loc = findItemLocation(inv, String(item?.id));
    const inGrid = !!loc && (loc.kind === 'main' || loc.kind === 'container');
    const canRotate = inGrid && getItemGrid(item).rotatable;
    return [
      {
        label: t('ContextOpen', 'Open Item Sheet'),
        icon: 'fa-solid fa-eye',
        onClick: (_event: any, target: HTMLElement) => this._openItemSheet(idOf(null, target))
      },
      {
        name: 'arpg-rotate',
        label: t('ContextRotate', 'Rotar'),
        icon: '<i class="fa-solid fa-rotate-right"></i>',
        group: 'action',
        condition: () => this.editable && item.isOwner !== false && canRotate,
        callback: (_event: any, target: HTMLElement) => void this._rotateContextItem(idOf(null, target))
      },
      {
        label: t('ContextDuplicate', 'Duplicate'),
        icon: 'fa-solid fa-copy',
        visible: () => this.editable && item.isOwner !== false,
        onClick: (_event: any, target: HTMLElement) => this._duplicateContextItem(idOf(null, target))
      },
      {
        label: t('ContextDelete', 'Delete'),
        icon: 'fa-solid fa-trash',
        visible: () => this.editable && item.isOwner !== false,
        onClick: (_event: any, target: HTMLElement) => this._deleteContextItem(idOf(null, target))
      },
      {
        label: t('ContextCopyLink', 'Copy Link'),
        icon: 'fa-solid fa-link',
        onClick: () => this._copyContextLink(item.id)
      }
    ];
  }

  async _duplicateContextItem(itemId?: string) {
    if (!itemId) return;
    const item = this.actor?.items?.get?.(itemId);
    if (!item) return;
    const data: any = typeof item.toObject === 'function' ? item.toObject() : { ...item };
    delete data._id;
    delete data.id;
    await this.actor.createEmbeddedDocuments('Item', [data]);
    this.render(true);
  }

  async _rotateContextItem(itemId?: string) {
    if (!this.editable || !itemId) return false;
    const item = this.actor?.items?.get?.(itemId);
    if (!item) return false;
    const inv = getActorInventory(this.actor);
    const loc = findItemLocation(inv, itemId);
    if (!loc || (loc.kind !== 'main' && loc.kind !== 'container')) return false;
    const zone = getInventoryZone(inv, String(loc.zoneId ?? (loc.kind === 'main' ? 'main' : '')));
    if (!zone) return false;
    const placement = this._normalizePlacement(itemId, zone);
    if (!placement) return false;
    const grid = getItemGrid(item);
    if (!grid.rotatable) return false;

    const state = this._buildEngineState(zone);
    if (!state.placements[itemId]) return false;
    const removed = removeItem(state, itemId);
    const nextRotated = !placement.rotated;
    const token = {
      id: itemId,
      grid,
      stack: placement.stack ?? getItemStack(item),
      stackKey: placement.stackKey ?? item.name
    };
    // First try the current cell; if the rotated footprint does not fit,
    // automatically search this zone for the first free position.
    let placed = placeItem(removed, token, placement.x, placement.y, nextRotated);
    if (!placed) {
      const spot = findFirstAvailable(removed, grid, nextRotated);
      if (spot) placed = placeItem(removed, token, spot.x, spot.y, nextRotated);
    }
    if (!placed) {
      ui.notifications?.warn(this._localize('ARPGINV.App.CannotRotate', 'No hay espacio para rotar este item.'));
      playInventorySound('invalid');
      return false;
    }

    if (zone) zone.placements = placed.placements;
    else zone.placements = placed.placements;
    if (!(await this._saveInventory(inv))) return false;
    playInventorySound('place');
    this.render(true);
    return true;
  }

  async _rotateCoinStack(itemId?: string) {
    if (!this.editable || !itemId || !this._isCoinId(itemId)) return false;
    const coin = this._coinTokens().find((c: any) => c.id === itemId);
    if (!coin?.grid?.rotatable) return false;
    const inv = getActorInventory(this.actor);
    const zone = getInventoryZone(inv, 'main');
    if (!zone) return false;
    const state = this._buildMainEngineState(zone);
    const current = state.placements?.[itemId];
    if (!current) return false;

    const removed = removeItem(state, itemId);
    const nextRotated = current.rotated !== true;
    const token = {
      id: itemId,
      grid: coin.grid,
      stack: coin.stack,
      stackKey: `coin:${coin.key}:${coin.index ?? 0}`
    };
    let placed = placeItem(removed, token, current.x, current.y, nextRotated);
    if (!placed) {
      const spot = findFirstAvailable(removed, coin.grid, nextRotated);
      if (spot) placed = placeItem(removed, token, spot.x, spot.y, nextRotated);
    }
    if (!placed) {
      ui.notifications?.warn(this._localize('ARPGINV.App.CannotRotate', 'No hay espacio para rotar este item.'));
      playInventorySound('invalid');
      return false;
    }

    zone.placements = placed.placements;
    if (!(await this._saveInventory(inv))) return false;
    playInventorySound('place');
    this.render(true);
    return true;
  }

  async _deleteCoinStack(itemId?: string) {
    if (!this.editable || !itemId || !this._isCoinId(itemId)) return false;
    const coin = this._coinTokens().find((c: any) => c.id === itemId);
    if (!coin) return false;
    const t = (key: string, fallback: string) => this._localize(`ARPGINV.Coins.${key}`, fallback);
    const DialogV2 = (foundry as any)?.applications?.api?.DialogV2;
    if (DialogV2?.confirm) {
      const content = t('DeleteContent', '¿Eliminar {name} x{amount}? Se restarán {amount} {key} del dinero real del actor.')
        .replace('{name}', String(coin.name ?? ''))
        .replace('{amount}', String(coin.amount ?? 0))
        .replace(/{key}/g, String(coin.key ?? '').toUpperCase());
      const answer = await DialogV2.confirm({
        window: { title: t('DeleteTitle', 'Eliminar pila de monedas') },
        content: `<p>${escapeHtml(content)}</p>`
      });
      if (!answer) return false;
    }

    const currency = readActorCurrency(this.actor);
    const next = currencyAfterRemovingStack(currency, coin.key, coin.amount);
    if (next[coin.key] === currency[coin.key]) return false;
    try {
      await this.actor.update({ 'system.currency': next });
    } catch (e) {
      warn('Could not update actor currency', e);
      ui.notifications?.warn?.(t('DeleteFailed', 'No se pudieron eliminar las monedas.'));
      playInventorySound('invalid');
      return false;
    }
    playInventorySound('place');
    ui.notifications?.info?.(t('Deleted', 'Eliminadas {name} x{amount}.')
      .replace('{name}', String(coin.name ?? ''))
      .replace('{amount}', String(coin.amount ?? 0)));
    this.render(true);
    return true;
  }

  _showCoinInfo() {
    const cfg = this._coinConfig();
    const currency = readActorCurrency(this.actor);
    const rows = coinSummary(cfg, currency);
    const t = (key: string, fallback: string) => this._localize(`ARPGINV.Coins.${key}`, fallback);
    const totalCount = coinTotalCount(currency);
    const totalGp = coinTotalGp(currency).toFixed(2);
    const plain = [
      `${t('InfoTotal', 'Total')}: ${totalCount}`,
      `${t('InfoTotalValue', 'Valor total')}: ${totalGp} ${t('InfoGp', 'gp')}`,
      ...rows.map((row) => `${row.name}: ${row.total} (${row.stacks}×${row.stackMax})`)
    ].join(' · ');

    const DialogV2 = (foundry as any)?.applications?.api?.DialogV2;
    if (!DialogV2) {
      ui.notifications?.info?.(plain);
      return;
    }
    const tableRows = rows.map((row) => `
      <tr>
        <td><img src="${escapeHtml(row.img)}" alt="" class="arpginv-coin-info__img"></td>
        <td>${escapeHtml(row.name)}${row.enabled ? '' : ` <small>(${escapeHtml(t('InfoDisabled', 'desactivada'))})</small>`}</td>
        <td class="arpginv-coin-info__num">${row.total}</td>
        <td class="arpginv-coin-info__num">${row.stacks}</td>
        <td class="arpginv-coin-info__num">${row.stackMax}</td>
      </tr>`).join('');
    const content = `
      <div class="arpginv-coin-info">
        <div class="arpginv-coin-info__totals">
          <span>${escapeHtml(t('InfoTotal', 'Total'))}: <strong>${totalCount}</strong></span>
          <span>${escapeHtml(t('InfoTotalValue', 'Valor total'))}: <strong>${totalGp}</strong> ${escapeHtml(t('InfoGp', 'gp'))}</span>
        </div>
        <table class="arpginv-coin-info__table">
          <thead><tr>
            <th></th>
            <th>${escapeHtml(t('InfoDenomination', 'Moneda'))}</th>
            <th>${escapeHtml(t('InfoAmount', 'Cantidad'))}</th>
            <th>${escapeHtml(t('InfoStacks', 'Pilas'))}</th>
            <th>${escapeHtml(t('InfoMaxPerStack', 'Máx. por pila'))}</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;
    new DialogV2({
      window: { title: t('InfoTitle', 'Información de monedas') },
      content,
      buttons: [{ action: 'close', label: t('InfoClose', 'Cerrar'), default: true }]
    }).render(true);
  }

  async _deleteContextItem(itemId?: string) {
    if (!itemId) return;
    const item = this.actor?.items?.get?.(itemId);
    if (!item) return;
    const DialogV2 = (foundry as any)?.applications?.api?.DialogV2;
    if (DialogV2?.confirm) {
      const answer = await DialogV2.confirm({
        window: { title: this._localize('ARPGINV.App.ContextDeleteTitle', 'Delete Item') },
        content: `<p>${this._localize('ARPGINV.App.ContextDeleteContent', 'Delete {name}?')
          .replace('{name}', String(item.name ?? ''))}</p>`
      });
      if (!answer) return;
    }
    await this.actor.deleteEmbeddedDocuments('Item', [itemId]);
    this.render(true);
  }

  async _copyContextLink(itemId?: string) {
    if (!itemId) return;
    const item = this.actor?.items?.get?.(itemId);
    if (!item?.uuid || !navigator.clipboard?.writeText) return;
    await navigator.clipboard.writeText(item.uuid);
    ui.notifications?.info?.(this._localize('ARPGINV.App.CopiedLink', 'Item link copied to clipboard.'));
  }

  /** Split off half (rounded up) or one item while dragging a stack. */
  async _splitForDrag(item: any, mode: 'half' | 'one') {
    const stack = getItemStack(item);
    const take = splitDragAmount(stack.current, mode);
    if (take < 1 || take >= stack.current) return null;
    const data: any = typeof item.toObject === 'function' ? item.toObject() : { ...item };
    delete data._id;
    delete data.id;
    data.system = { ...(data.system ?? {}), quantity: take, equipped: false, container: null };
    data.flags = { ...(data.flags ?? {}) };
    data.flags[MODULE_ID] = {
      ...(data.flags[MODULE_ID] ?? {}),
      stack: { current: take, max: stack.max }
    };
    const created: any[] = await this.actor.createEmbeddedDocuments('Item', [data]);
    const newItem = created?.[0];
    if (!newItem) return null;
    const remaining = stack.current - take;
    await item.update({
      'system.quantity': remaining,
      [`flags.${MODULE_ID}.stack`]: { current: remaining, max: stack.max }
    });
    return newItem;
  }

  _switchZone(zoneId: string, inv?: any) {
    const def = this._zoneDefs(inv ?? getActorInventory(this.actor)).find((zone) => zone.id === zoneId);
    if (!def) return;
    if (!def.available) {
      this._warnUnavailableContainer(def);
      return;
    }
    this.activeZone = zoneId;
    this.render(true);
  }

  async _activateFocused() {
    const active = document.activeElement as HTMLElement | null;
    const itemId = active?.dataset?.itemId;
    if (!itemId) return;
    if (active?.classList.contains('arpginv-slot')) await this._unequipItem(itemId);
    else await this._moveItemToZone(itemId, this.activeZone);
  }

  _registerUiKeyHandler() {
    if (this._uiKeyHandler) return;
    this._uiKeyHandler = (ev: KeyboardEvent) => {
      if (!this.rendered) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT'
        || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        if (ev.code === 'Escape') target.blur();
        return;
      }
      if (ev.code === 'Escape') {
        if (this.dragItemId) {
          // Cancel the active drag instead of closing the window.
          this._dragCanceled = true;
          return;
        }
        ev.preventDefault();
        this.close();
        return;
      }
      if (/^Digit[123]$/.test(ev.code)) {
        const inv = getActorInventory(this.actor);
        const zone = this._zoneDefs(inv)[Number(ev.code.slice(-1)) - 1];
        if (zone) {
          ev.preventDefault();
          this._switchZone(zone.id, inv);
        }
        return;
      }
      if (ev.code === 'Enter') {
        if ((target as HTMLElement | null)?.dataset?.itemId) {
          ev.preventDefault();
          this._activateFocused();
        }
      }
    };
    document.addEventListener('keydown', this._uiKeyHandler);
  }

  async _unequipItem(itemId: string) {
    if (!this.editable) return false;
    const item = this.actor?.items?.get?.(itemId);
    if (!item) return false;
    const inv = getActorInventory(this.actor);
    for (const slotId of Object.keys(inv.equipment ?? {})) {
      if (inv.equipment[slotId] === itemId) inv.equipment[slotId] = null;
    }
    const state = this._buildEngineState(inv);
    const grid = this._effectiveGrid(item, false);
    const spot = findFirstAvailable(state, grid, false);
    if (!spot) {
      ui.notifications?.warn('No free space in the main inventory');
      playInventorySound('invalid');
      return false;
    }
    const token = { id: itemId, grid, stack: getItemStack(item), stackKey: item.name };
    const placed = placeItem(state, token, spot.x, spot.y, false);
    if (!placed) return false;
    inv.placements = placed.placements;
    if (!(await this._saveInventory(inv))) return false;
    const updates = new Map<string, any>();
    this._syncItemPlacement(item, 'main', updates);
    await flushItemUpdates(this.actor, updates);
    playInventorySound('place');
    this.render(true);
    return true;
  }

  /** Build a grid DOM for any zone (main/container/trash) using the same inventory logic. */
  _buildGridElement(zone: any, inv: any, zoneId: string, isActive: boolean): HTMLElement {
    const grid = document.createElement('div');
    grid.className = 'arpginv-grid';
    grid.style.pointerEvents = 'auto';
    grid.style.gridTemplateColumns = `repeat(${zone.capacity.cols}, ${CELL_SIZE}px)`;
    grid.style.gridTemplateRows = `repeat(${zone.capacity.rows}, ${CELL_SIZE}px)`;
    grid.dataset.cols = String(zone.capacity.cols);
    grid.dataset.rows = String(zone.capacity.rows);
    grid.dataset.zoneId = zoneId;

    const total = zone.capacity.cols * zone.capacity.rows;
    const enabled = Math.max(0, Math.min(total, Number.isFinite(zone.capacity?.spaces) ? Math.floor(zone.capacity.spaces) : total));
    for (let y = 0; y < zone.capacity.rows; y++) {
      for (let x = 0; x < zone.capacity.cols; x++) {
        const index = y * zone.capacity.cols + x;
        if (index >= enabled) continue; // exact capacity: no phantom cells
        const cell = document.createElement('div');
        cell.className = 'arpginv-cell';
        cell.dataset.x = String(x);
        cell.dataset.y = String(y);
        cell.style.gridColumn = String(x + 1);
        cell.style.gridRow = String(y + 1);
        grid.appendChild(cell);
      }
    }

    // Render coins in main grid (virtual items backed by actor.system.currency)
    if (zoneId === 'main') {
      for (const coin of this._coinTokens()) {
        const p = zone.placements?.[coin.id];
        if (!p) continue;
        const rotated = p.rotated === true;
        const el = document.createElement('div');
        el.className = `arpginv-item arpginv-item--coin rarity-common${rotated ? ' arpginv-item--coin-rotated' : ''}`;
        el.draggable = this.editable;
        el.dataset.itemId = coin.id;
        el.dataset.coinKey = coin.key;
        el.style.gridColumn = `${p.x + 1} / span ${p.w}`;
        el.style.gridRow = `${p.y + 1} / span ${p.h}`;
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', `${coin.name}: ${coin.amount}${rotated ? ' · ' + this._localize('ARPGINV.App.ContextRotate', 'Rotar') : ''}`);
        const img = document.createElement('img');
        // Keep the artwork upright and filling the effective frame; rotating
        // the <img> itself distorted the icon inside a swapped WxH cell.
        img.className = 'arpginv-item__img';
        img.src = coin.img;
        img.alt = coin.name;
        img.draggable = false;
        img.style.pointerEvents = 'none';
        (img as any).onerror = () => { img.src = 'icons/svg/coins.svg'; };
        el.appendChild(img);
        const qty = document.createElement('span');
        qty.className = 'arpginv-item__stack';
        qty.textContent = `x${coin.amount}`;
        el.appendChild(qty);
        if (rotated) {
          const mark = document.createElement('span');
          mark.className = 'arpginv-item__rotate-mark';
          mark.setAttribute('aria-hidden', 'true');
          mark.textContent = '⟳';
          el.appendChild(mark);
        }
        const source = { kind: 'main', zoneId: 'main' };
        el.addEventListener('dragstart', (ev) => this._beginDrag(ev, coin.id, source));
        grid.appendChild(el);
      }
    }

    for (const item of this.actor.items ?? []) {
      if (!isInventoryItem(item)) continue;
      const p = this._normalizePlacement(item.id, zone);
      if (!p) continue;
      const el = document.createElement('div');
      el.className = `arpginv-item ${rarityClass(item)}`;
      el.draggable = this.editable;
      el.dataset.itemId = item.id;
      el.style.gridColumn = `${p.x + 1} / span ${p.w}`;
      el.style.gridRow = `${p.y + 1} / span ${p.h}`;
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      try { el.setAttribute('aria-label', itemTooltip(item)); } catch (_e) { el.setAttribute('aria-label', item.name ?? ''); }
      appendImage(el, item, p.rotated === true);
      appendAttunement(el, item);
      appendStackBadge(el, item);
      const source = findItemLocation(inv, item.id) ?? { kind: zoneId === 'main' ? 'main' : 'container', zoneId };
      el.addEventListener('dragstart', (ev) => this._beginDrag(ev, item.id, source));
      grid.appendChild(el);
    }

    const updateDragPreview = (clientX: number, clientY: number) => {
      this._lastMouse = { x: clientX, y: clientY };
      if (!this.dragItemId) return;
      const cell = this._cellFromPoint(grid, clientX, clientY);
      const item = this._isCoinId(this.dragItemId)
        ? this._coinTokens().find((c: any) => c.id === this.dragItemId)
        : this.actor?.items?.get?.(this.dragItemId);
      if (!cell || !item) {
        this._clearDropHighlight(grid);
        return;
      }
      const gridDims = this._effectiveGrid(item, this.dragRotated);
      const baseGrid = this._isCoinId(this.dragItemId)
        ? (item as any).grid
        : getItemGrid(item);
      const state = (zoneId === 'main') ? this._buildMainEngineState(zone) : this._buildEngineState(zone);
      const working = zone.placements[this.dragItemId]
        ? removeItem(state, this.dragItemId)
        : state;
      const token = {
        id: this.dragItemId,
        grid: baseGrid,
        stack: this._isCoinId(this.dragItemId) ? (item as any).stack : this._zoneStack(item, zone),
        stackKey: this._isCoinId(this.dragItemId)
          ? `coin:${(item as any).key}:${(item as any).index ?? 0}`
          : item.name
      };
      const placed = placeOrStack(working, token, cell.x, cell.y, this.dragRotated);
      const swap = placed ? null : this._bagSwap(
        state, zone, this.dragItemId, itemIdAt(working, cell.x, cell.y), gridDims, token.stack
      );
      const valid = !!placed || !!swap;
      this._highlightCells(grid, cell.x, cell.y, gridDims, valid);
      this._setDropHighlight(grid, valid);
    };
    grid.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this._updateDragPreview = updateDragPreview;
      updateDragPreview(ev.clientX, ev.clientY);
    });
    grid.addEventListener('dragleave', (ev) => {
      const next = ev.relatedTarget as Node | null;
      if (next && grid.contains(next)) return;
      this._clearDropHighlight(grid);
    });
    grid.addEventListener('drop', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      // Mark synchronously so the dragend fallback never applies the move twice.
      this._dragHandled = true;
      this._clearDropHighlight(grid);
      const cell = this._cellFromPoint(grid, ev.clientX, ev.clientY);
      if (!cell) return;
      let draggedId = this.dragItemId ?? this._lastDragItemId;
      if (!draggedId) {
        const raw = String(ev.dataTransfer?.getData('text/plain') ?? '').trim();
        if (raw) {
          if (this.actor?.items?.get?.(raw)) draggedId = raw;
          else {
            try {
              const j = JSON.parse(raw);
              const cand = String(j?.id ?? j?._id ?? '').trim();
              if (cand && this.actor?.items?.get?.(cand)) draggedId = cand;
              const uuid = String(j?.uuid ?? '').trim();
              if (!draggedId && uuid) {
                const m = uuid.match(/Item\.([^\.]+)$/);
                const id = m?.[1] ?? uuid.split('.').pop() ?? '';
                if (id && this.actor?.items?.get?.(id)) draggedId = id;
              }
            } catch (_e) {
              const m = raw.match(/Item\.([^\.]+)$/);
              const id = m?.[1] ?? (raw.includes('.') ? raw.split('.').pop() : '');
              if (id && this.actor?.items?.get?.(id)) draggedId = id;
            }
          }
        }
      }
      if (draggedId) {
        this.dragItemId = draggedId;
        await this._placeDraggedInZone(zoneId, cell.x, cell.y);
        return;
      }
      await this._dropExternalItem(ev, zoneId, cell.x, cell.y);
    });

    return grid;
  }

  async _renderHTML() {
    if (!this.actor) {
      const empty = document.createElement('div');
      empty.className = `arpginv-root arpg-inventory__root ${this._themeClass()}`;
      empty.textContent = 'No actor selected.';
      return empty;
    }

    const inv = getActorInventory(this.actor);

    // NOTE: Do not "repair" the trash zone here. The trash is now a real,
    // user-facing 6x6 zone: any cleanup on render would delete items the user
    // just dropped in (the drop already persisted them). The old v0.10.35/36
    // migration has already run in v0.10.37 and must never touch live trash.

    const beforeAutoPlace = JSON.stringify([
      inv.placements,
      (inv.containers ?? []).map((c: any) => c.placements),
      inv.trash?.placements
    ]);
    await this._autoPlaceAll(inv);
    // Ensure coins are placed in main grid (virtual items).
    this._buildMainEngineState(inv);
    // A render is read-only most of the time. Only write the flag when the
    // auto-placement or coin pass actually changed something: one document
    // update per render was the main source of the UI feeling slow.
    const afterAutoPlace = JSON.stringify([
      inv.placements,
      (inv.containers ?? []).map((c: any) => c.placements),
      inv.trash?.placements
    ]);
    if (afterAutoPlace !== beforeAutoPlace) await setActorInventory(this.actor, inv);

    const zoneDefs = this._zoneDefs(inv);
    if (!zoneDefs.some((def) => def.id === this.activeZone && def.available)) this.activeZone = 'main';
    const zone = getInventoryZone(inv, this.activeZone) ?? inv;

    const weight = actorWeight(this.actor);
    const capacity = inv.capacity;
    const paneWidth = MAIN_GRID_COLS * CELL_SIZE + (MAIN_GRID_COLS - 1) * 2 + 12;
    const weaponSets = normalizeWeaponSets(inv.weaponSets);
    const pct = capacity.maxWeight > 0 ? Math.min(100, (weight / capacity.maxWeight) * 100) : 0;

    const context: any = {
      themeClass: this._themeClass(),
      menuId: this.contextMenuId,
      editable: this.editable,
      art: this.actor.img || this.actor.prototypeToken?.texture?.src || 'icons/svg/mystery-man.svg',
      paneWidth,
      weaponSetsLabel: this._localize('ARPGINV.App.WeaponSets', 'Weapon sets'),
      weaponSets: WEAPON_SET_IDS.map((id) => {
        const hands = weaponSets.active === id ? captureWeaponSet(inv.equipment) : weaponSets.sets[id];
        return { id, active: weaponSets.active === id, title: this._weaponSetTitle(id, hands) };
      }),
      pct,
      weightLabel: `${weight.toFixed(1)} / ${capacity.maxWeight}`,
      overweight: weight > capacity.maxWeight,
      cols: zone.capacity.cols,
      rows: zone.capacity.rows
    };

    let root: HTMLElement;
    try {
      const render = (foundry as any)?.applications?.handlebars?.renderTemplate
        ?? (globalThis as any).renderTemplate;
      const html = await render('modules/arpg-inventory/templates/inventory.hbs', context);
      const wrap = document.createElement('div');
      wrap.innerHTML = html;
      root = (wrap.firstElementChild as HTMLElement) ?? document.createElement('div');
    } catch (e) {
      warn('Handlebars render failed, using fallback shell', e);
      root = document.createElement('div');
      root.className = `arpginv-root arpg-inventory__root ${this._themeClass()}`;
      root.dataset.arpgMenuRoot = this.contextMenuId;
      root.innerHTML = `<div class="arpginv-layout"><div class="arpginv-equipment"><img class="arpginv-equipment__portrait" src="${context.art}" alt=""/><div class="arpginv-equipment__frame"></div></div><div class="arpginv-inventory-pane" style="width:${paneWidth}px"><div class="arpginv-weapon-bar"><div class="arpginv-weapon-info-wrap"><div class="arpginv-weapon-sets"></div><div class="arpginv-weapon-info"></div></div><div class="arpginv-weapon-pair"></div></div><div class="arpginv-weight"><div class="arpginv-weight__fill"></div><span class="arpginv-weight__label"></span></div><div class="arpginv-tabs"></div><div class="arpginv-ux"></div><div class="arpginv-zone-info"></div><div class="arpginv-grid"></div></div></div>`;
    }
    root.classList.add(this._themeClass());
    root.dataset.arpgMenuRoot = this.contextMenuId;
    if (context.overweight) root.classList.add('arpginv-overweight');

    const weightBar = root.querySelector('.arpginv-weight') as HTMLElement;
    const fill = root.querySelector('.arpginv-weight__fill') as HTMLElement;
    if (fill) { fill.style.width = `${pct}%`; fill.classList.toggle('arpginv-weight__fill--over', pct >= 100); fill.classList.toggle('arpginv-weight__fill--warn', pct >= 75 && pct < 100); }
    const weightLabel = root.querySelector('.arpginv-weight__label') as HTMLElement;
    if (weightLabel) weightLabel.textContent = context.weightLabel;

    const layout = root.querySelector('.arpginv-layout') as HTMLElement;
    const inventoryPane = root.querySelector('.arpginv-inventory-pane') as HTMLElement;
    inventoryPane.style.width = `${paneWidth}px`;
    const weaponBar = root.querySelector('.arpginv-weapon-bar') as HTMLElement;
    const weaponInfo = root.querySelector('.arpginv-weapon-info') as HTMLElement;
    const weaponInfoWrap = root.querySelector('.arpginv-weapon-info-wrap') as HTMLElement;
    const setBar = root.querySelector('.arpginv-weapon-sets') as HTMLElement;
    const weaponPair = root.querySelector('.arpginv-weapon-pair') as HTMLElement;
    weaponBar.replaceChildren();
    weaponPair.replaceChildren();
    setBar.replaceChildren();
    for (const setId of WEAPON_SET_IDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `arpginv-weapon-set${weaponSets.active === setId ? ' arpginv-weapon-set--active' : ''}`;
      btn.dataset.set = setId;
      if (setId === UNARMED_SET_ID) {
        // Set III shows only the fist SVG; no "III" text label.
        btn.classList.add('arpginv-weapon-set--unarmed');
        btn.innerHTML = UNARMED_FIST_SVG;
      } else {
        btn.textContent = setId;
      }
      const hands = weaponSets.active === setId ? captureWeaponSet(inv.equipment) : weaponSets.sets[setId];
      const title = this._weaponSetTitle(setId, hands);
      btn.setAttribute('aria-label', title);
      btn.setAttribute('aria-pressed', String(weaponSets.active === setId));
      btn.title = title;
      btn.addEventListener('click', async (ev) => { ev.preventDefault(); ev.stopPropagation(); await this._selectWeaponSet(setId); });
      setBar.appendChild(btn);
    }
    const equipment = root.querySelector('.arpginv-equipment') as HTMLElement;
    const portrait = root.querySelector('.arpginv-equipment__portrait') as HTMLImageElement;
    if (portrait) portrait.src = context.art;
    const frame = root.querySelector('.arpginv-equipment__frame') as HTMLElement;
    frame.replaceChildren();

    for (const slot of EQUIPMENT_SLOTS) {
      const slotEl = document.createElement('div');
      slotEl.className = `arpginv-slot arpginv-slot--${slot.id} arpginv-slot--${slot.side}`;
      slotEl.dataset.slot = slot.id;
      slotEl.tabIndex = 0;
      slotEl.setAttribute('role', 'button');
      slotEl.setAttribute('aria-label', slot.label);

      const itemId = inv.equipment[slot.id];
      const item = itemId ? this.actor.items.get(itemId) : null;
      if (item) {
        // Every slot now holds a real Item document, including the unarmed set.
        slotEl.classList.add('has-item', `arpginv-rarity--${rarityClass(item).replace('arpginv-rarity--', '')}`);
        slotEl.draggable = this.editable;
        slotEl.dataset.itemId = item.id;
        slotEl.setAttribute('aria-label', itemTooltip(item, slot.label));
        appendImage(slotEl, item);
        appendAttunement(slotEl, item);
        appendStackBadge(slotEl, item);

        // A two-handed weapon appears in both hands. The offhand copy is a
        // muted mirror: same image, greyed out, with the real weapon in main.
        const mirror = slot.id === 'offhand'
          && String(inv.equipment?.mainhand ?? '') === String(item.id)
          && this._usesTwoHands(item);
        if (mirror) {
          slotEl.classList.add('arpginv-slot--mirror-hand');
          slotEl.setAttribute('aria-label', `${itemTooltip(item, slot.label)} · 2 manos`);
        }

        // Hands toggle lives on the equipped image, bottom-right corner.
        if (slot.side === 'weapon' && this.editable && weaponHands(item) === 'versatile') {
          const primary = slot.id === 'mainhand'
            || (slot.id === 'offhand' && String(inv.equipment?.mainhand ?? '') !== String(item.id));
          if (primary) {
            const activeTwoHanded = this._usesTwoHands(item);
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = `arpginv-slot__hands-toggle ${activeTwoHanded ? 'is-active' : 'is-inactive'}`;
            toggle.draggable = false;
            toggle.title = activeTwoHanded ? 'Volver a una mano' : 'Usar a dos manos';
            toggle.setAttribute('aria-label', toggle.title);
            toggle.setAttribute('aria-pressed', String(activeTwoHanded));
            const toggleIcon = document.createElement('img');
            toggleIcon.src = TWO_HANDS_ICON;
            toggleIcon.alt = '';
            toggleIcon.setAttribute('aria-hidden', 'true');
            toggle.appendChild(toggleIcon);
            toggle.addEventListener('click', async (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              await this._toggleTwoHanded(String(item.id));
            });
            toggle.addEventListener('dragstart', (ev) => ev.stopPropagation());
            slotEl.classList.add('arpginv-slot--hands-toggle');
            slotEl.appendChild(toggle);
          }
        }

        slotEl.addEventListener('pointerdown', (ev) => {
          if (ev.button !== 0) return;
          this._weaponClick = {
            slot: slot.id,
            itemId: String(item.id),
            x: ev.clientX,
            y: ev.clientY,
            moved: false
          };
          delete slotEl.dataset.arpgDidDrag;
        });
        slotEl.addEventListener('pointermove', (ev) => {
          const state = this._weaponClick;
          if (!state || state.slot !== slot.id || state.moved) return;
          const dx = ev.clientX - state.x;
          const dy = ev.clientY - state.y;
          if (Math.hypot(dx, dy) > 4) state.moved = true;
        });
        slotEl.addEventListener('pointerup', () => {
          // Keep moved state for the click handler; reset on next pointerdown.
        });
        slotEl.addEventListener('dragstart', (ev) => {
          const state = this._weaponClick;
          if (state?.slot === slot.id) state.moved = true;
          slotEl.dataset.arpgDidDrag = 'true';
          this._beginDrag(ev, item.id, { kind: 'equipment', slot: slot.id });
        });
      } else {
        const icon = slotPlaceholder(slot.id);
        if (icon) {
          const placeholder = document.createElement('img');
          placeholder.className = 'arpginv-slot__placeholder';
          placeholder.src = icon;
          placeholder.alt = '';
          placeholder.setAttribute('aria-hidden', 'true');
          slotEl.appendChild(placeholder);
        }
      }
      const labelEl = document.createElement('span');
      labelEl.className = 'arpginv-slot__label';
      labelEl.textContent = slot.label;
      slotEl.appendChild(labelEl);

      slotEl.addEventListener('dragover', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      });
      slotEl.addEventListener('drop', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this._dragHandled = true;
        await this._equipDragged(slot.id);
      });
      slotEl.addEventListener('click', (ev) => {
        if (slot.side !== 'weapon') return;
        ev.stopPropagation();
        const slotItemId = inv.equipment?.[slot.id] ? String(inv.equipment[slot.id]) : '';
        const slotItem = slotItemId ? this.actor?.items?.get?.(slotItemId) : null;
        this.weaponInfoSlot = slot.id;
        this._updateWeaponInfo(inv, root);
        // A plain click (not the end of a drag) uses the weapon so Foundry/dnd5e
        // opens its normal attack/use workflow. We avoid click-after-drag with a
        // tiny movement guard tracked on pointerdown.
        const didDrag = slotEl.dataset.arpgDidDrag === 'true' || this._weaponClick?.moved === true;
        delete slotEl.dataset.arpgDidDrag;
        if (this._weaponClick?.slot === slot.id) this._weaponClick.moved = false;
        if (didDrag) return;
        if (slotItem && (slot.id === 'mainhand' || slot.id === 'offhand' || String(slotItem.type ?? '').toLowerCase() === 'weapon')) {
          void this._useWeaponItem(String(slotItem.id), ev);
        }
      });

      if (slot.side === 'weapon') {
        if (slot.id === 'mainhand') weaponBar.appendChild(slotEl);
        else weaponPair.appendChild(slotEl);
      } else {
        frame.appendChild(slotEl);
      }
    }
    // Add mainhand before weaponInfoWrap in final order: mainhand, infoWrap, weaponPair
    const mainhandEl = weaponBar.querySelector('[data-slot="mainhand"]');
    weaponBar.replaceChildren();
    if (mainhandEl) weaponBar.appendChild(mainhandEl);
    weaponBar.append(weaponInfoWrap, weaponPair);


    // Zone tabs (main + containers).
    const tabs = document.createElement('div');
    tabs.className = 'arpginv-tabs';
    for (const def of zoneDefs) {
      if (def.id === 'trash') continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `arpginv-tab ${def.available ? 'arpginv-tab--available' : 'arpginv-tab--inactive'}`;
      if (def.id === this.activeZone) btn.classList.add('active');
      btn.dataset.zone = def.id;
      const noContainer = this._localize('ARPGINV.App.NoContainer', 'Sin contenedor');
      btn.title = def.available ? def.name : `${def.name} (${noContainer})`;
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-disabled', String(!def.available));
      const icon = document.createElement('img');
      icon.className = 'arpginv-tab__icon';
      icon.src = def.icon;
      icon.alt = '';
      icon.setAttribute('aria-hidden', 'true');
      btn.appendChild(icon);
      btn.draggable = true;
      btn.addEventListener('click', () => this._switchZone(def.id));
      btn.addEventListener('dragstart', (ev) => {
        ev.stopPropagation();
        this.dragTabId = def.id;
        ev.dataTransfer?.setData('text/plain', `tab:${def.id}`);
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
        btn.classList.add('dragging');
      });
      btn.addEventListener('dragend', () => {
        this.dragTabId = null;
        btn.classList.remove('dragging');
        tabs.querySelectorAll('.arpginv-tab--drop-target')
          .forEach((el) => el.classList.remove('arpginv-tab--drop-target'));
      });
      btn.addEventListener('dragenter', (ev) => {
        if (!this.dragTabId || this.dragTabId === def.id) return;
        ev.preventDefault();
        btn.classList.add('arpginv-tab--drop-target');
      });
      btn.addEventListener('dragleave', () => btn.classList.remove('arpginv-tab--drop-target'));
      btn.addEventListener('dragover', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      });
      btn.addEventListener('drop', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this._dragHandled = true;
        btn.classList.remove('arpginv-tab--drop-target');
        if (this.dragTabId) {
          const draggedTab = this.dragTabId;
          this.dragTabId = null;
          await this._reorderContainerTab(draggedTab, def.id);
          return;
        }
        await this._moveDraggedToZone(def.id);
      });
      tabs.appendChild(btn);
    }

    // Zone info: volume (cells) + weight + coins (right side).
    const info = document.createElement('div');
    info.className = 'arpginv-zone-info';
    const usedCells = zoneUsedCells(zone);
    const totalCells = Math.max(0, Math.min(zone.capacity.cols * zone.capacity.rows,
      Number.isFinite(zone.capacity?.spaces) ? Math.floor(zone.capacity.spaces) : zone.capacity.cols * zone.capacity.rows));
    const zoneLoad = zoneWeight(this.actor, zone);
    const capacityLabel = zone.capacity.mode === 'count'
      ? `Loaded ${Object.values(zone.placements).reduce(
          (sum: number, p: any) => sum + (p?.stack?.current ?? 1), 0
        )}/${zone.capacity.maxCount}`
      : `Weight ${zoneLoad.toFixed(1)}/${zone.capacity.maxWeight}`;
    const left = document.createElement('span');
    left.className = 'arpginv-zone-info__left';
    left.textContent = `Cells ${usedCells}/${totalCells} · ${capacityLabel}`;
    info.appendChild(left);

    const coins = document.createElement('div');
    coins.className = 'arpginv-coins';
    coins.title = this._localize('ARPGINV.Coins.InfoHint', 'Clic para ver la información general de las monedas');
    coins.setAttribute('role', 'button');
    coins.tabIndex = 0;
    coins.setAttribute('aria-label', this._localize('ARPGINV.Coins.InfoTitle', 'Información de monedas'));
    coins.addEventListener('click', () => this._showCoinInfo());
    coins.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      this._showCoinInfo();
    });
    const currency = readActorCurrency(this.actor);
    const cfg = this._coinConfig();
    for (const key of COIN_KEYS) {
      const c = cfg[key];
      if (!c?.enabled) continue;
      const amount = Number(currency[key] ?? 0) || 0;
      const chip = document.createElement('div');
      chip.className = 'arpginv-coin';
      chip.dataset.coin = key;
      chip.title = `${c.name}: ${amount}`;
      const img = document.createElement('img');
      img.src = c.mainImg || c.low?.img || '';
      img.alt = c.name;
      (img as any).onerror = () => { img.src = 'icons/svg/coins.svg'; };
      const val = document.createElement('span');
      val.className = 'arpginv-coin__value';
      val.textContent = String(amount);
      chip.append(img, val);
      coins.appendChild(chip);
    }
    const infoIcon = document.createElement('span');
    infoIcon.className = 'arpginv-coins__info';
    infoIcon.setAttribute('aria-hidden', 'true');
    infoIcon.textContent = 'ⓘ';
    coins.appendChild(infoIcon);
    info.appendChild(coins);

    const grid = this._buildGridElement(zone, inv, this.activeZone, true);

    // Drag rotation is attached on dragstart via capture listener so R works
    // reliably while a native drag is active.

    const ux = this._buildFilterBar();
    inventoryPane.replaceChildren(weaponBar, weightBar, tabs, ux, info, grid);

    root.addEventListener('mouseover', (ev) => {
      const target = (ev.target as HTMLElement)?.closest<HTMLElement>('[data-item-id]');
      if (target && root.contains(target)) this._showTooltip(target);
    });
    root.addEventListener('mouseout', (ev) => {
      const target = (ev.target as HTMLElement)?.closest<HTMLElement>('[data-item-id]');
      if (target) this._hideTooltip();
    });
    root.addEventListener('focusin', (ev) => {
      const target = (ev.target as HTMLElement)?.closest<HTMLElement>('[data-item-id]');
      if (target) this._showTooltip(target);
    });
    root.addEventListener('focusout', () => this._hideTooltip());
    root.addEventListener('dblclick', (ev) => {
      const source = ev.target as HTMLElement | null;
      if (source?.closest('.arpginv-slot__hands-toggle')) return;
      const target = source?.closest<HTMLElement>('[data-item-id]');
      if (!target || !root.contains(target)) return;
      if (this._isCoinId(target.dataset.itemId)) return;
      ev.preventDefault();
      ev.stopPropagation();
      void this._openItemSheet(target.dataset.itemId);
    });

    this._registerUiKeyHandler();
    this._applyFilters(root);
    this._updateWeaponInfo(inv, root);
    this._buildContextMenu(root);
    return root;
  }

  _beginDrag(ev: DragEvent, itemId: string, source: any) {
    if (!this.editable) return;
    this.dragItemId = itemId;
    this._lastDragItemId = itemId;
    this.dragSource = source;
    this.dragSplit = ev.shiftKey ? 'half' : ((ev.ctrlKey || ev.metaKey) ? 'one' : null);
    this._lastMouse = { x: ev.clientX, y: ev.clientY };
    this._lastPointer = { x: ev.clientX, y: ev.clientY };
    this._dragHandled = false;
    this._dragCanceled = false;
    // Preserve current rotation for items already placed in a grid zone.
    this.dragRotated = false;
    try {
      const inv = getActorInventory(this.actor);
      const loc = source?.kind === 'main' || source?.kind === 'container'
        ? source
        : findItemLocation(inv, itemId);
      if (loc?.kind === 'main' || loc?.kind === 'container') {
        const zone = getInventoryZone(inv, String(loc.zoneId ?? 'main'));
        const p = zone?.placements?.[itemId];
        if (p) {
          if (this._isCoinId(itemId)) {
            const coin = this._coinTokens().find((c: any) => c.id === itemId);
            if (coin?.grid?.rotatable) this.dragRotated = p.rotated === true;
          } else {
            const item = this.actor?.items?.get?.(itemId);
            if (item && getItemGrid(item).rotatable) this.dragRotated = p.rotated === true;
          }
        }
      }
    } catch (_e) {}
    try {
      const item = this.actor?.items?.get?.(itemId);
      ev.dataTransfer?.setData('text/plain', itemId);
      ev.dataTransfer?.setData('application/json', JSON.stringify({ type: 'Item', id: itemId, uuid: item?.uuid ?? undefined }));
    } catch (_e) {
      ev.dataTransfer?.setData('text/plain', itemId);
    }
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
    const target = ev.currentTarget as HTMLElement | null;
    target?.classList.add('dragging');
    // Ensure app can receive key events during native drag.
    try { (this.element as HTMLElement | null)?.focus?.(); } catch (_e) {}
    this._attachDragRotateListener();
    // Native drop is handled first when available. The dragend fallback moves
    // the item only when no drop handler could intercept the gesture
    // (cross-window drops between separate ApplicationV2 windows).
    this._attachDragPointerTracker();
  }

  _attachDragPointerTracker() {
    this._detachDragPointerTracker();
    this._dragEndHandled = false;
    this._dragPointerHandler = (ev: DragEvent) => {
      if (!this.dragItemId) return;
      this._lastPointer = { x: ev.clientX, y: ev.clientY };
    };
    // Capture phase so a framework/window handler cannot swallow dragend.
    this._dragEndHandler = (ev: DragEvent) => {
      if (this._dragEndHandled) return;
      this._dragEndHandled = true;
      this._handleDragEnd(ev);
    };
    document.addEventListener('dragover', this._dragPointerHandler, true);
    document.addEventListener('dragend', this._dragEndHandler, true);
  }

  _detachDragPointerTracker() {
    if (this._dragPointerHandler) {
      document.removeEventListener('dragover', this._dragPointerHandler, true);
      this._dragPointerHandler = null;
    }
    if (this._dragEndHandler) {
      document.removeEventListener('dragend', this._dragEndHandler, true);
      this._dragEndHandler = null;
    }
  }

  _markDragHandled() {
    this._dragHandled = true;
  }

  _pointInside(el: HTMLElement, x: number, y: number) {
    const rect = el.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  _handleDragEnd(ev: DragEvent) {
    const hasCoords = Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY)
      && (ev.clientX !== 0 || ev.clientY !== 0);
    const x = hasCoords ? ev.clientX : (this._lastPointer?.x ?? 0);
    const y = hasCoords ? ev.clientY : (this._lastPointer?.y ?? 0);
    const id = this.dragItemId ?? this._lastDragItemId;
    // Delay lets a native drop handler (which is async due to saving) mark the
    // gesture as handled before the fallback is considered.
    setTimeout(() => {
      void (async () => {
        try {
          if (id && !this._dragHandled && !this._dragCanceled) {
            await this._resolveDragDropFallback(id, x, y);
          }
        } catch (e) {
          warn('Drag drop fallback failed', e);
        }
        this._endDrag();
      })();
    }, 0);
  }

  /**
   * Last-resort destination resolver for drags that never produced a `drop`
   * event. It reads the pointer position from dragend and checks the trash
   * window, inventory grid, equipment slots and container tabs.
   */
  async _resolveDragDropFallback(itemId: string, x: number, y: number): Promise<boolean> {
    const el = this.element as HTMLElement | null;
    if (!this.rendered || !el || !this._pointInside(el, x, y)) return false;
    this.dragItemId = itemId;
    this._lastDragItemId = itemId;
    this.dragSource = findItemLocation(getActorInventory(this.actor), itemId);
    this._dragHandled = true;
    const target = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!target) return false;

    const slotEl = target.closest<HTMLElement>('[data-slot]');
    if (slotEl?.dataset?.slot) return this._equipDragged(slotEl.dataset.slot);

    const gridEl = target.closest<HTMLElement>('.arpginv-grid[data-zone-id]');
    if (gridEl) {
      const cell = this._cellFromPoint(gridEl, x, y);
      if (cell) return this._placeDraggedInZone(gridEl.dataset.zoneId || 'main', cell.x, cell.y);
    }

    const tabEl = target.closest<HTMLElement>('.arpginv-tab[data-zone]');
    if (tabEl?.dataset?.zone) return this._moveDraggedToZone(tabEl.dataset.zone);
    return false;
  }

  _attachDragRotateListener() {
    this._detachDragRotateListener();
    this._dragKeyHandler = (ev: KeyboardEvent) => {
      if (!this.dragItemId) return;
      if (ev.code === 'Escape' || ev.key === 'Escape') {
        this._dragCanceled = true;
        return;
      }
      const isRotate = ev.code === 'KeyR' || ev.key === 'r' || ev.key === 'R';
      if (!isRotate) return;
      const coin = this._isCoinId(this.dragItemId)
        ? this._coinTokens().find((c: any) => c.id === this.dragItemId)
        : null;
      const item = coin ? null : this.actor?.items?.get?.(this.dragItemId);
      const rotatable = coin?.grid?.rotatable === true || (!!item && getItemGrid(item).rotatable);
      if (!rotatable) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.dragRotated = !this.dragRotated;
      if (this._lastMouse) this._updateDragPreview?.(this._lastMouse.x, this._lastMouse.y);
    };
    document.addEventListener('keydown', this._dragKeyHandler, true);
  }

  _detachDragRotateListener() {
    if (this._dragKeyHandler) {
      document.removeEventListener('keydown', this._dragKeyHandler, true);
      this._dragKeyHandler = null;
    }
  }

  _endDrag() {
    // Keep lastDragItemId briefly so cross-window drops (trash) can resolve
    // even if dragend fires before drop.
    this._lastDragItemId = this.dragItemId ?? this._lastDragItemId ?? null;
    this.dragItemId = null;
    this.dragRotated = false;
    this.dragSource = null;
    this.dragSplit = null;
    this._updateDragPreview = null;
    this._detachDragRotateListener();
    this._detachDragPointerTracker();
    const grid = this.element?.querySelector('.arpginv-grid') as HTMLElement | null;
    if (grid) this._clearDropHighlight(grid);
    this.element?.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
    // Clear fallback after the drop event window.
    setTimeout(() => {
      if (!this.dragItemId) this._lastDragItemId = null;
    }, 500);
  }

  async _dropExternalItem(ev: DragEvent, zoneId: string, x: number, y: number) {
    if (!this.editable) return false;
    const data = this._readDropData(ev);
    const item = await this._resolveDroppedItem(data);
    if (!item) return false;

    const owned = this.actor?.items?.get?.(String(item.id));
    if (owned && isInventoryItem(owned)) {
      this.dragItemId = String(owned.id);
      this.dragSource = findItemLocation(getActorInventory(this.actor), String(owned.id));
      this.dragRotated = false;
      this.dragSplit = null;
      return this._placeDraggedInZone(zoneId, x, y);
    }

    const obj = typeof item.toObject === 'function' ? item.toObject() : { ...item };
    delete obj._id; delete obj.id;
    if (!isInventoryItem({ ...obj, type: obj.type })) {
      ui.notifications?.warn('Ese tipo de item no se puede colocar en el inventario ARPG.');
      return false;
    }

    const created: any[] = await this.actor.createEmbeddedDocuments('Item', [obj]);
    const newItem = created?.[0];
    if (!newItem) return false;

    this.dragItemId = String(newItem.id);
    this.dragSource = null;
    this.dragRotated = false;
    this.dragSplit = null;
    return this._placeDraggedInZone(zoneId, x, y);
  }

  _readDropData(ev: DragEvent): any {
    try {
      const raw = ev.dataTransfer?.getData('text/plain');
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_e) {
      try {
        const raw = ev.dataTransfer?.getData('text/plain');
        return raw ? { type: 'plain', value: raw } : null;
      } catch (_e2) {
        return null;
      }
    }
  }

  async _resolveDroppedItem(data: any): Promise<any | null> {
    if (!data) return null;
    const uuid = data.uuid ?? data.data?.uuid;
    if (uuid && typeof uuid === 'string') {
      try {
        const doc = await (globalThis as any).fromUuid?.(uuid);
        if (doc?.documentName === 'Item') return doc;
      } catch (_e) {}
    }
    const id = data.id ?? data._id ?? data.data?._id
      ?? (data.type === 'plain' ? data.value : null);
    if (id && this.actor?.items?.get?.(String(id))) return this.actor.items.get(String(id));
    return null;
  }

  async _placeDraggedInZone(zoneId: string, x: number, y: number) {
    // One document batch: hooks must not re-render and auto-place the split
    // stack before this drop finishes writing its final cell.
    return withInventoryBatch(() => this._placeDraggedInZoneNow(zoneId, x, y));
  }

  async _placeDraggedInZoneNow(zoneId: string, x: number, y: number) {
    if (!this.editable) return false;
    const inv = getActorInventory(this.actor);
    const def = this._zoneDefs(inv).find((zone) => zone.id === zoneId);
    if (!def) return false;
    if (!def.available) {
      this._warnUnavailableContainer(def);
      return false;
    }
    const sourceId = this.dragItemId ?? this._lastDragItemId;
    if (!sourceId) return false;

    // Coins are virtual main-grid items (actor currency).
    if (this._isCoinId(sourceId)) {
      if (zoneId !== 'main') {
        ui.notifications?.warn('Las monedas solo pueden ir en el inventario principal.');
        playInventorySound('invalid');
        return false;
      }
      const zone = getInventoryZone(inv, 'main');
      const coin = this._coinTokens().find((c: any) => c.id === sourceId);
      if (!zone || !coin) return false;
      const rotated = this.dragRotated && coin.grid.rotatable === true;
      const state = this._buildMainEngineState(zone);
      const working = zone.placements[sourceId] ? removeItem(state, sourceId) : state;
      if (!canPlace(working, coin.grid, x, y, rotated)) {
        ui.notifications?.warn('No hay espacio para esta moneda aquí.');
        playInventorySound('invalid');
        return false;
      }
      const placed = placeItem(working, {
        id: coin.id,
        grid: coin.grid,
        stack: coin.stack,
        stackKey: `coin:${coin.key}:${coin.index ?? 0}`
      }, x, y, rotated);
      if (!placed) return false;
      zone.placements = { ...(zone.placements ?? {}), ...placed.placements };
      if (!(await this._saveInventory(inv))) { this._endDrag(); return false; }
      playInventorySound('place');
      this._endDrag();
      await this.render(true);
      return true;
    }

    const sourceItem = this.actor?.items?.get?.(sourceId);
    if (!sourceItem || !isInventoryItem(sourceItem)) return false;
    this.dragItemId = sourceId;

    // Shift or Ctrl drag splits a new stack off the source; only the new stack
    // is dragged, so the original keeps the remainder in its original cell.
    let draggedId = sourceId;
    let item = sourceItem;
    if (this.dragSplit && isItemStackable(sourceItem)) {
      const split = await this._splitForDrag(sourceItem, this.dragSplit);
      if (split) {
        draggedId = split.id;
        item = split;
      }
    }

    const zone = getInventoryZone(inv, zoneId);
    if (!zone) return false;

    if (zone.capacity.mode === 'count' && getItemStack(item).current > zone.capacity.maxCount) {
      ui.notifications?.warn('Container capacity exceeded');
      playInventorySound('invalid');
      return false;
    }
    const gridDims = this._effectiveGrid(item, this.dragRotated);
    const baseGrid = getItemGrid(item);
    const stack = this._zoneStack(item, zone);
    const state = this._buildEngineState(zone);
    const token = { id: draggedId, grid: baseGrid, stack, stackKey: item.name };

    // Build the state before clearing the source: a bag swapped in this zone
    // keeps its previous anchor, which the swap helper then exchanges.
    const swapped = this._bagSwap(state, zone, draggedId, itemIdAt(state, x, y), gridDims, stack);
    removeItemFromInventory(inv, draggedId);

    let placements: any;
    let consumed = false;
    let partial = false;
    let targetId = draggedId;
    if (swapped) {
      placements = swapped.placements;
    } else {
      const working = removeItem(state, draggedId);
      const res = placeOrStack(working, token, x, y, this.dragRotated);
      if (!res) {
        ui.notifications?.warn('Cannot place item here');
        playInventorySound('invalid');
        return false;
      }
      placements = res.state.placements;
      consumed = res.consumed;
      partial = res.partial === true;
      targetId = res.targetId;
    }
    const targetZone = getInventoryZone(inv, zoneId);
    if (targetZone) targetZone.placements = placements;

    if (!(await this._saveInventory(inv))) {
      this._endDrag();
      return false;
    }
    const updates = new Map<string, any>();
    if (consumed) {
      this._persistStack(targetId, placements, updates);
      this._syncItemPlacement(this.actor.items.get(targetId), zoneId, updates);
      await flushItemUpdates(this.actor, updates);
      await deleteItems(this.actor, [draggedId]);
      playInventorySound('stack');
    } else {
      if (partial) {
        this._persistStack(targetId, placements, updates);
        this._persistStack(draggedId, placements, updates);
      }
      this._syncItemPlacement(item, zoneId, updates);
      await flushItemUpdates(this.actor, updates);
      playInventorySound(partial ? 'stack' : 'place');
    }
    this._endDrag();
    await this.render(true);
    return true;
  }

  async _equipDragged(slotId: string) {
    if (!this.editable) return false;
    const draggedId = this.dragItemId;
    const dragged = this.actor?.items?.get?.(draggedId);
    if (!draggedId || !dragged || !isInventoryItem(dragged)) return false;
    const inv = getActorInventory(this.actor);
    inv.weaponSets = normalizeWeaponSets(inv.weaponSets);
    // Dragging the real unarmed-strike item to a hand puts it in set III.
    if (isUnarmedStrikeItem(dragged) && (slotId === 'mainhand' || slotId === 'offhand')) {
      const previous = inv.weaponSets.active;
      inv.weaponSets.active = UNARMED_SET_ID;
      inv.weaponSets.sets[UNARMED_SET_ID] = { mainhand: draggedId, offhand: null };
      return withInventoryBatch(() => this._applyWeaponSet(inv, previous, inv.weaponSets.sets[UNARMED_SET_ID]));
    }
    let activeSet = inv.weaponSets.active;
    // Equipping a real weapon leaves the unarmed mode and uses set I.
    if (activeSet === UNARMED_SET_ID) {
      inv.weaponSets.active = 'I';
      inv.weaponSets.sets.I = { mainhand: null, offhand: null };
      activeSet = 'I';
    }
    // Preserve inactive-set references for displaced items; active set is updated explicitly.
    const inactiveRefs = new Map<string, Array<{ set: WeaponSetId; slot: 'mainhand' | 'offhand' }>>();
    for (const setId of WEAPON_SET_IDS) {
      if (setId === activeSet) continue;
      const set = inv.weaponSets.sets[setId];
      for (const slot of ['mainhand', 'offhand'] as const) {
        const id = set?.[slot];
        if (!id) continue;
        const list = inactiveRefs.get(String(id)) ?? [];
        list.push({ set: setId, slot });
        inactiveRefs.set(String(id), list);
      }
    }

    removeItemFromInventory(inv, draggedId);
    const slots = this._equipSlotsFor(dragged, slotId);
    const displaced = this._assignEquipmentSlots(inv, draggedId, slots);
    const isWeaponHand = slots.includes('mainhand') || slots.includes('offhand');
    if (isWeaponHand) {
      for (const slot of slots) inv.weaponSets.sets[activeSet][slot as 'mainhand' | 'offhand'] = draggedId;
    }
    // Restore displaced items to inactive sets where they were stored.
    for (const id of displaced) {
      const refs = inactiveRefs.get(String(id)) ?? [];
      for (const ref of refs) inv.weaponSets.sets[ref.set][ref.slot] = id;
    }
    // Displaced items no longer in any active equipment/set slot go to main bag.
    for (const id of displaced) {
      const inSet = WEAPON_SET_IDS.some((s) => {
        const set = inv.weaponSets.sets[s];
        return String(set.mainhand) === id || String(set.offhand) === id;
      });
      const inEquip = Object.values(inv.equipment ?? {}).some((v) => String(v) === id);
      if (!inSet && !inEquip) inv.placements[id] ??= null; // auto-place will handle
    }

    if (!(await this._saveInventory(inv))) return false;
    const updates = new Map<string, any>();
    this._syncItemEquipped(dragged, true, updates);
    for (const id of displaced) {
      const stillEquipped = Object.values(inv.equipment ?? {}).some((v) => String(v) === String(id));
      this._syncItemEquipped(this.actor?.items?.get?.(id), stillEquipped, updates);
    }
    await flushItemUpdates(this.actor, updates);
    this.weaponInfoSlot = slotId === 'ammo' ? 'mainhand' : slotId;
    playInventorySound('equip');
    this._endDrag();
    this.render(true);
    return true;
  }

  /** Move an item to the first free cell of a zone (drop on tab, Enter key). */
  async _moveItemToZone(itemId: string, zoneId: string) {
    if (!this.editable) return false;
    return withInventoryBatch(async () => {
      if (this._isCoinId(itemId) && zoneId !== 'main') {
        ui.notifications?.warn('Las monedas solo pueden ir en el inventario principal.');
        playInventorySound('invalid');
        return false;
      }
      const inv = getActorInventory(this.actor);
      const def = this._zoneDefs(inv).find((zone) => zone.id === zoneId);
      if (!def) return false;
      if (!def.available) {
        this._warnUnavailableContainer(def);
        return false;
      }

      if (this._isCoinId(itemId)) {
        const coin = this._coinTokens().find((c: any) => c.id === itemId);
        if (!coin) return false;
        const zone = getInventoryZone(inv, 'main');
        if (!zone) return false;
        const original = zone.placements?.[itemId] ?? null;
        const rotated = original?.rotated === true;
        const state = this._buildMainEngineState(zone);
        const working = state.placements?.[itemId] ? removeItem(state, itemId) : state;
        const spot = findFirstAvailable(working, coin.grid, rotated)
          ?? (rotated ? findFirstAvailable(working, coin.grid, false) : null);
        if (!spot) { if (original) zone.placements[itemId] = original; ui.notifications?.warn('No free space in this container'); playInventorySound('invalid'); return false; }
        const useRotation = rotated && canPlace(working, coin.grid, spot.x, spot.y, rotated);
        const placed = placeItem(working, {
          id: coin.id,
          grid: coin.grid,
          stack: coin.stack,
          stackKey: `coin:${coin.key}:${coin.index ?? 0}`
        }, spot.x, spot.y, useRotation);
        if (!placed) { if (original) zone.placements[itemId] = original; ui.notifications?.warn('No free space in this container'); playInventorySound('invalid'); return false; }
        delete zone.placements[itemId];
        zone.placements = { ...(zone.placements ?? {}), ...placed.placements };
        if (!(await this._saveInventory(inv))) return false;
        playInventorySound('place');
        this._endDrag();
        await this.render(true);
        return true;
      }

      const item = this.actor?.items?.get?.(itemId);
      if (!item || !isInventoryItem(item)) return false;

      const originalLoc = findItemLocation(inv, String(itemId));
      const originalZone = originalLoc ? getInventoryZone(inv, String(originalLoc.zoneId ?? 'main')) : null;
      const originalPlacement = originalZone?.placements?.[String(itemId)] ?? null;

      removeItemFromInventory(inv, String(itemId));
      const zone = getInventoryZone(inv, zoneId);
      if (!zone) {
        if (originalZone) originalZone.placements[String(itemId)] = originalPlacement;
        return false;
      }
      const grid = this._effectiveGrid(item, false);
      const state = this._buildEngineState(zone);
      const spot = findFirstAvailable(state, grid, false);
      if (!spot) {
        if (originalZone) originalZone.placements[String(itemId)] = originalPlacement;
        ui.notifications?.warn('No free space in this container');
        playInventorySound('invalid');
        return false;
      }
      const token = { id: String(itemId), grid, stack: getItemStack(item), stackKey: item.name };
      const placed = placeItem(state, token, spot.x, spot.y, false);
      if (!placed) {
        if (originalZone) originalZone.placements[String(itemId)] = originalPlacement;
        return false;
      }
      const targetZone = getInventoryZone(inv, zoneId);
      if (targetZone) targetZone.placements = placed.placements;
      if (!(await this._saveInventory(inv))) return false;
      const updates = new Map<string, any>();
      this._syncItemPlacement(item, zoneId, updates);
      await flushItemUpdates(this.actor, updates);
      playInventorySound('place');
      this._endDrag();
      await this.render(true);
      return true;
    });
  }

  /** Move the dragged item to the first free cell of a zone (drop on tab). */
  async _moveDraggedToZone(zoneId: string) {
    const draggedId = this.dragItemId;
    if (!draggedId) return false;
    return this._moveItemToZone(draggedId, zoneId);
  }

  _cellFromPoint(grid: HTMLElement, clientX: number, clientY: number) {
    const cols = Number(grid.dataset.cols) || 0;
    const rows = Number(grid.dataset.rows) || 0;
    const cells = grid.querySelectorAll<HTMLElement>('.arpginv-cell');
    if (!cells.length) return null;
    const first = cells[0].getBoundingClientRect();
    // find a cell in next column/row (last row may be partial)
    const secondSameRow = Array.from(cells).find((c) => Number(c.dataset.y) === 0 && Number(c.dataset.x) === 1);
    const firstNextRow = Array.from(cells).find((c) => Number(c.dataset.y) === 1 && Number(c.dataset.x) === 0);
    const nextX = secondSameRow?.getBoundingClientRect();
    const nextY = firstNextRow?.getBoundingClientRect();
    return pointToCell({
      left: first.left,
      top: first.top,
      stepX: nextX ? nextX.left - first.left : first.width,
      stepY: nextY ? nextY.top - first.top : first.height,
      cols,
      rows
    }, clientX, clientY);
  }

  _setDropHighlight(grid: HTMLElement, valid: boolean) {
    grid.classList.toggle('drop-valid', valid);
    grid.classList.toggle('drop-invalid', !valid);
  }

  _clearDropHighlight(grid: HTMLElement) {
    grid.classList.remove('drop-valid', 'drop-invalid');
    this._clearCellHighlight(grid);
  }

  _clearCellHighlight(grid: HTMLElement) {
    grid.querySelectorAll<HTMLElement>('.arpginv-cell').forEach((cell) => {
      cell.classList.remove('drop-ok', 'drop-bad');
      cell.style.background = '';
      cell.style.borderColor = '';
      cell.style.boxShadow = '';
    });
  }

  _highlightCells(grid: HTMLElement, x: number, y: number, dims: any, valid: boolean) {
    this._clearCellHighlight(grid);
    const bg = valid ? 'rgba(76, 175, 80, 0.65)' : 'rgba(244, 67, 54, 0.65)';
    const border = valid ? '#4caf50' : '#f44336';
    grid.querySelectorAll<HTMLElement>('.arpginv-cell').forEach((cell) => {
      const cx = Number(cell.dataset.x);
      const cy = Number(cell.dataset.y);
      if (cx >= x && cx < x + dims.w && cy >= y && cy < y + dims.h) {
        cell.style.background = bg;
        cell.style.borderColor = border;
        cell.style.boxShadow = `inset 0 0 8px ${border}`;
        cell.classList.add(valid ? 'drop-ok' : 'drop-bad');
      }
    });
  }

  _replaceHTML(element: HTMLElement, root: HTMLElement) {
    root.replaceChildren(element);
  }



  async close(options: any = {}) {
    this._detachDragRotateListener();
    this._detachDragPointerTracker();
    if (this._uiKeyHandler) {
      document.removeEventListener('keydown', this._uiKeyHandler);
      this._uiKeyHandler = null;
    }
    this._hideTooltip();
    this._tooltipEl?.remove();
    this._tooltipEl = null;
    this._endDrag();
    return super.close(options);
  }
}
