import { MODULE_ID } from '../constants';
import { TRASH_ZONE_ID, getInventoryZone, removeItemFromInventory, normalizePlacement } from '../data/grid-model';
import { getActorInventory, getItemStack, getItemGrid, isItemStackable, setActorInventory } from '../data/inventory-service';
import { isInventoryItem } from '../data/inventory-items';
import { canEditInventory } from '../data/permissions';
import { deleteItems, flushItemUpdates } from '../utils/item-updates';
import { pointToCell } from '../engine/grid-geometry';
import { createGridState, placeItem, placeOrStack, findFirstAvailable } from '../engine/grid-engine';
import { playInventorySound } from '../utils/sound';
import { warn } from '../utils/logger';
import { withInventoryBatch } from '../utils/inventory-batch';
import type { InventoryApp } from './inventory-app';

const CELL = 34;

function rarityClass(item: any) {
  const raw = String(item?.system?.rarity ?? item?.rarity ?? 'common');
  const slug = raw.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `arpginv-rarity--${slug || 'common'}`;
}

export class TrashApp extends foundry.applications.api.ApplicationV2 {
  actor: any;
  inventoryApp: InventoryApp;

  constructor(options: any = {}) {
    super(options);
    this.actor = options.actor ?? null;
    this.inventoryApp = options.inventoryApp;
  }

  static DEFAULT_OPTIONS = {
    id: 'arpg-inventory-trash',
    classes: ['arpg-inventory', 'arpg-trash-window'],
    window: { title: 'Trash', resizable: false, minimizable: false },
    position: { width: 260, height: 'auto' }
  };

  get title() { return this._t('ARPGINV.Trash.Title', 'Trash'); }
  get editable() { return canEditInventory(game?.user, this.actor); }

  _t(key: string, fallback: string) {
    try { return (game as any).i18n?.localize?.(key) || fallback; } catch (_e) { return fallback; }
  }

  getItems() {
    const inv = getActorInventory(this.actor);
    const zone = getInventoryZone(inv, TRASH_ZONE_ID);
    const out: any[] = [];
    if (!zone) return out;
    for (const item of this.actor?.items ?? []) {
      if (!isInventoryItem(item)) continue;
      if (zone.placements?.[String(item.id)]) out.push(item);
    }
    return out;
  }

  hasItems() { return this.getItems().length > 0; }

  async confirmCloseIfNeeded(): Promise<boolean> {
    if (!this.hasItems()) return true;
    const content = this._t(
      'ARPGINV.Trash.ConfirmClose',
      'La papelera tiene items. Si cierras esta ventana se eliminarán. ¿Continuar?'
    );
    const ok = await this._confirm(
      this._t('ARPGINV.Trash.ConfirmCloseTitle', 'Vaciar papelera'),
      content
    );
    if (!ok) return false;
    await this.purgeItems({ confirm: false, silent: true });
    return true;
  }

  async _confirm(title: string, content: string): Promise<boolean> {
    // DialogV2 (v12+/v13)
    const D2 = (foundry as any).applications?.api?.DialogV2;
    if (D2?.confirm) {
      try {
        const r = await D2.confirm({
          window: { title },
          content: `<p>${content}</p>`,
          rejectClose: false,
          modal: true
        });
        return !!r;
      } catch (_e) { /* fall through */ }
    }
    // Legacy Dialog
    const D1 = (globalThis as any).Dialog;
    if (D1?.confirm) {
      return !!(await D1.confirm({
        title,
        content: `<p>${content}</p>`,
        yes: () => true,
        no: () => false,
        defaultYes: false
      }));
    }
    return window.confirm(content);
  }

  async purgeItems(opts: { confirm?: boolean; silent?: boolean } = {}) {
    const items = this.getItems();
    if (!items.length) return true;
    if (opts.confirm !== false) {
      const ok = await this._confirm(
        this._t('ARPGINV.Trash.ConfirmDeleteTitle', 'Eliminar items de la papelera'),
        this._t('ARPGINV.Trash.ConfirmDelete', 'Esto eliminará todos los items de la papelera. Esta acción no se puede deshacer. ¿Continuar?')
      );
      if (!ok) return false;
    }
    const ids = items.map((i) => String(i.id));
    await deleteItems(this.actor, ids);
    // Clean stale placements just in case.
    try {
      const inv = getActorInventory(this.actor);
      if (inv?.trash?.placements) {
        let changed = false;
        for (const id of ids) { if (inv.trash.placements[id]) { delete inv.trash.placements[id]; changed = true; } }
        if (changed) await (this.actor as any)?.setFlag?.(MODULE_ID, 'inventory', inv);
      }
    } catch (_e) { /* best effort */ }
    if (!opts.silent) playInventorySound('place');
    this.render(true);
    this.inventoryApp?.render?.(true);
    return true;
  }

  // ---- core: move item to trash (self-contained) ----
  async moveItemToTrash(itemId: string, x?: number, y?: number): Promise<boolean> {
    if (!this.editable) return false;
    return withInventoryBatch(async () => {
      const id = String(itemId ?? '').trim();
      const item = this.actor?.items?.get?.(id);
      if (!id || !item || !isInventoryItem(item)) {
        warn('Trash: invalid item', { id });
        return false;
      }

      const inv = getActorInventory(this.actor);
      if (!inv?.trash) {
        warn('Trash: no trash zone in inventory');
        return false;
      }
      const trash = inv.trash;
      const cols = Number(trash.capacity?.cols) || 6;
      const rows = Number(trash.capacity?.rows) || 6;

      // Save original location for rollback.
      const prev = this._snapshotLocation(inv, id);

      // Remove from everywhere.
      removeItemFromInventory(inv, id);

      // Build grid state from remaining trash placements.
      let state = createGridState(cols, rows);
      for (const [pid, raw] of Object.entries(trash.placements ?? {})) {
        if (!raw) continue;
        const p: any = raw;
        const it = this.actor?.items?.get?.(pid);
        const grid = it ? getItemGrid(it) : { w: p.w ?? 1, h: p.h ?? 1, rotatable: false };
        const token = { id: pid, grid, stack: p.stack ?? (it ? getItemStack(it) : { current: 1, max: 1 }), stackKey: p.stackKey ?? it?.name ?? pid };
        const placed = placeItem(state, { ...token, grid: { w: p.w ?? grid.w, h: p.h ?? grid.h, rotatable: true } }, p.x ?? 0, p.y ?? 0, false);
        if (placed) {
          state = placed;
          state.placements[pid] = { ...state.placements[pid], rotated: !!p.rotated, stack: token.stack, stackKey: token.stackKey };
        }
      }

      const grid = getItemGrid(item);
      const token = { id, grid, stack: getItemStack(item), stackKey: item.name ?? id };
      const wantX = Number.isFinite(Number(x)) ? Math.max(0, Math.floor(Number(x))) : 0;
      const wantY = Number.isFinite(Number(y)) ? Math.max(0, Math.floor(Number(y))) : 0;

      let res = placeOrStack(state, token, wantX, wantY, false);
      if (!res) {
        const spot = findFirstAvailable(state, grid, false);
        if (spot) res = placeOrStack(state, token, spot.x, spot.y, false);
      }
      if (!res) {
        this._restoreLocation(inv, id, prev);
        ui.notifications?.warn(this._t('ARPGINV.Trash.DropFailed', 'No se pudo mover el item a la papelera.'));
        playInventorySound('invalid');
        return false;
      }

      trash.placements = res.state.placements;

      const saved = await setActorInventory(this.actor, inv);
      if (!saved?.applied) {
        warn('Trash: save failed/conflict', saved);
        return false;
      }

      // Sync dnd5e fields: not equipped, no real container.
      const updates = new Map<string, any>();
      const changes: any = {};
      if (item.system?.equipped !== undefined) changes['system.equipped'] = false;
      if (item.system?.container !== undefined) changes['system.container'] = null;
      if (Object.keys(changes).length) updates.set(id, { _id: id, ...changes });
      await flushItemUpdates(this.actor, updates);

      playInventorySound('place');
      this.inventoryApp?._endDrag?.();
      this.render(true);
      this.inventoryApp?.render?.(true);
      return true;
    });
  }

  _snapshotLocation(inv: any, itemId: string) {
    const loc = { kind: null as any, zoneId: null as any, placement: null as any, equipmentSlot: null as any, weapon: null as any };
    // equipment
    for (const [slot, val] of Object.entries(inv.equipment ?? {})) {
      if (String(val ?? '') === itemId) { loc.kind = 'equipment'; loc.equipmentSlot = slot; }
    }
    // weapon sets
    for (const setId of ['I', 'II'] as const) {
      const set = inv.weaponSets?.sets?.[setId];
      for (const slot of ['mainhand', 'offhand'] as const) {
        if (String(set?.[slot] ?? '') === itemId) loc.weapon = { setId, slot };
      }
    }
    // main
    if (inv.placements?.[itemId]) { loc.kind = 'main'; loc.zoneId = 'main'; loc.placement = { ...inv.placements[itemId] }; }
    // trash
    if (inv.trash?.placements?.[itemId]) { loc.kind = 'trash'; loc.zoneId = 'trash'; loc.placement = { ...inv.trash.placements[itemId] }; }
    // containers
    for (const c of inv.containers ?? []) {
      if (c.placements?.[itemId]) { loc.kind = 'container'; loc.zoneId = c.id; loc.placement = { ...c.placements[itemId] }; }
    }
    return loc;
  }

  _restoreLocation(inv: any, itemId: string, snap: any) {
    if (!snap) return;
    if (snap.kind === 'main') inv.placements[itemId] = snap.placement ?? null;
    else if (snap.kind === 'trash' && inv.trash) inv.trash.placements[itemId] = snap.placement ?? null;
    else if (snap.kind === 'container') {
      const c = (inv.containers ?? []).find((x: any) => x.id === snap.zoneId);
      if (c) c.placements[itemId] = snap.placement ?? null;
    } else if (snap.kind === 'equipment' && snap.equipmentSlot) {
      inv.equipment[snap.equipmentSlot] = itemId;
    }
    if (snap.weapon?.setId && snap.weapon?.slot) {
      inv.weaponSets = inv.weaponSets ?? { active: 'I', sets: { I: { mainhand: null, offhand: null }, II: { mainhand: null, offhand: null } } };
      inv.weaponSets.sets[snap.weapon.setId] = inv.weaponSets.sets[snap.weapon.setId] ?? { mainhand: null, offhand: null };
      inv.weaponSets.sets[snap.weapon.setId][snap.weapon.slot] = itemId;
    }
  }

  async returnItemToInventory(itemId: string): Promise<boolean> {
    if (!this.editable) return false;
    const id = String(itemId ?? '').trim();
    const item = this.actor?.items?.get?.(id);
    if (!id || !item) return false;

    const inv = getActorInventory(this.actor);
    const trash = getInventoryZone(inv, TRASH_ZONE_ID);
    if (!trash?.placements?.[id]) return false;

    const prev = this._snapshotLocation(inv, id);
    removeItemFromInventory(inv, id);

    // place in main
    const main = getInventoryZone(inv, 'main');
    if (!main) { this._restoreLocation(inv, id, prev); return false; }
    let state = this._buildMainState(inv, main);
    const grid = getItemGrid(item);
    const token = { id, grid, stack: getItemStack(item), stackKey: item.name ?? id };
    const spot = findFirstAvailable(state, grid, false);
    if (!spot) {
      // restore to trash
      trash.placements[id] = prev.placement ?? { x: 0, y: 0, w: grid.w, h: grid.h, rotated: false, stack: getItemStack(item) };
      ui.notifications?.warn(this._t('ARPGINV.Trash.NoSpace', 'No hay espacio en el inventario principal.'));
      playInventorySound('invalid');
      this.render(true);
      return false;
    }
    const placed = placeItem(state, token, spot.x, spot.y, false);
    if (!placed) { trash.placements[id] = prev.placement ?? null; return false; }
    main.placements = placed.placements;

    const saved = await setActorInventory(this.actor, inv);
    if (!saved?.applied) return false;

    const updates = new Map<string, any>();
    const changes: any = {};
    if (item.system?.container !== undefined) changes['system.container'] = null;
    if (item.system?.equipped !== undefined) changes['system.equipped'] = false;
    if (Object.keys(changes).length) updates.set(id, { _id: id, ...changes });
    await flushItemUpdates(this.actor, updates);

    playInventorySound('place');
    this.inventoryApp?._endDrag?.();
    this.render(true);
    this.inventoryApp?.render?.(true);
    return true;
  }

  _buildMainState(inv: any, zone: any) {
    let state = createGridState(zone.capacity.cols, zone.capacity.rows);
    for (const [pid, raw] of Object.entries(zone.placements ?? {})) {
      if (!raw) continue;
      const p: any = raw;
      const it = this.actor?.items?.get?.(pid);
      const grid = it ? getItemGrid(it) : { w: p.w ?? 1, h: p.h ?? 1, rotatable: false };
      const token = { id: pid, grid, stack: p.stack ?? (it ? getItemStack(it) : { current: 1, max: 1 }), stackKey: p.stackKey ?? it?.name ?? pid };
      const placed = placeItem(state, { ...token, grid: { w: p.w ?? grid.w, h: p.h ?? grid.h, rotatable: true } }, p.x ?? 0, p.y ?? 0, false);
      if (placed) {
        state = placed;
        state.placements[pid] = { ...state.placements[pid], rotated: !!p.rotated, stack: token.stack, stackKey: token.stackKey };
      }
    }
    return state;
  }

  // ---- UI ----
  async _renderHTML() {
    const root = document.createElement('div');
    root.className = 'arpg-trash__root';

    const header = document.createElement('div');
    header.className = 'arpg-trash__header';

    const hint = document.createElement('div');
    hint.className = 'arpg-trash__hint';
    hint.textContent = this._t('ARPGINV.Trash.Hint', 'Arrastra items aquí. Doble clic para devolverlos al inventario.');

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'arpg-trash__delete';
    del.title = this._t('ARPGINV.Trash.DeleteAll', 'Eliminar todo');
    del.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
    del.disabled = !this.editable;
    del.addEventListener('click', async (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      await this.purgeItems({ confirm: true });
    });

    header.append(hint, del);

    const inv = getActorInventory(this.actor);
    const zone = getInventoryZone(inv, TRASH_ZONE_ID) ?? { capacity: { cols: 6, rows: 6 }, placements: {} };
    const cols = Number(zone.capacity?.cols) || 6;
    const rows = Number(zone.capacity?.rows) || 6;

    const grid = document.createElement('div');
    grid.className = 'arpginv-grid arpg-trash__grid';
    grid.style.gridTemplateColumns = `repeat(${cols}, ${CELL}px)`;
    grid.style.gridTemplateRows = `repeat(${rows}, ${CELL}px)`;
    grid.dataset.cols = String(cols);
    grid.dataset.rows = String(rows);

    // cells
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cell = document.createElement('div');
        cell.className = 'arpginv-cell';
        cell.dataset.x = String(x);
        cell.dataset.y = String(y);
        cell.style.gridColumn = String(x + 1);
        cell.style.gridRow = String(y + 1);
        grid.appendChild(cell);
      }
    }

    // items
    for (const item of this.actor?.items ?? []) {
      if (!isInventoryItem(item)) continue;
      const p = (zone.placements ?? {})[String(item.id)];
      if (!p) continue;
      const el = document.createElement('div');
      el.className = `arpginv-item ${rarityClass(item)}`;
      el.draggable = this.editable;
      el.dataset.itemId = String(item.id);
      el.style.gridColumn = `${(p.x ?? 0) + 1} / span ${p.w ?? 1}`;
      el.style.gridRow = `${(p.y ?? 0) + 1} / span ${p.h ?? 1}`;
      el.tabIndex = 0;
      el.title = item.name ?? '';

      if (item.img) {
        const img = document.createElement('img');
        img.className = 'arpginv-item__img';
        img.src = item.img;
        img.alt = item.name ?? '';
        img.draggable = false;
        if (p.rotated) {
          img.classList.add('arpginv-item__img--rotated');
          const base = getItemGrid(item);
          img.style.setProperty('--arpginv-rotate-width', `${base.w * CELL}px`);
          img.style.setProperty('--arpginv-rotate-height', `${base.h * CELL}px`);
        }
        el.appendChild(img);
      }
      if (isItemStackable(item)) {
        const badge = document.createElement('span');
        badge.className = 'arpginv-item__stack';
        badge.textContent = `x${getItemStack(item).current}`;
        el.appendChild(badge);
      }

      el.addEventListener('dragstart', (ev) => {
        const id = String(item.id);
        const app: any = this.inventoryApp;
        if (app) { app.dragItemId = id; app._lastDragItemId = id; app.dragSource = { kind: 'trash', zoneId: TRASH_ZONE_ID }; app.dragRotated = !!p.rotated; app.dragSplit = null; }
        ev.dataTransfer?.setData('text/plain', id);
        try { ev.dataTransfer?.setData('application/json', JSON.stringify({ id, uuid: item.uuid, type: 'Item' })); } catch (_e) {}
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
      });
      el.addEventListener('dragend', () => (this.inventoryApp as any)?._endDrag?.());
      el.addEventListener('dblclick', async (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        await this.returnItemToInventory(String(item.id));
      });

      grid.appendChild(el);
    }

    // ---- drop ----
    const resolveId = (ev: DragEvent): string => {
      const app: any = this.inventoryApp;
      const candidates: string[] = [];
      const push = (v: any) => { const s = String(v ?? '').trim(); if (s) candidates.push(s); };
      push(app?.dragItemId);
      push(app?._lastDragItemId);

      // plain
      const plain = String(ev.dataTransfer?.getData('text/plain') ?? '').trim();
      if (plain) {
        if (plain.startsWith('{')) {
          try { const j = JSON.parse(plain); push(j?.id); push(j?._id); if (j?.uuid) push(String(j.uuid).split('.').pop()); } catch (_e) {}
        } else {
          push(plain);
          if (plain.includes('.')) push(plain.split('.').pop());
        }
      }
      // json
      const json = String(ev.dataTransfer?.getData('application/json') ?? '').trim();
      if (json.startsWith('{')) {
        try { const j = JSON.parse(json); push(j?.id); push(j?._id); if (j?.uuid) push(String(j.uuid).split('.').pop()); } catch (_e) {}
      }
      // Foundry helper
      try {
        const getData = (globalThis as any).TextEditor?.getDragEventData;
        if (typeof getData === 'function') {
          const d = getData(ev);
          push(d?.id); push(d?._id);
          if (d?.uuid) push(String(d.uuid).split('.').pop());
        }
      } catch (_e) {}

      for (const c of candidates) {
        if (this.actor?.items?.get?.(c)) return c;
      }
      return '';
    };

    const resolveCell = (ev: DragEvent) => {
      const cells = [...grid.querySelectorAll('.arpginv-cell')] as HTMLElement[];
      if (!cells.length) return { x: 0, y: 0 };
      const first = cells[0].getBoundingClientRect();
      const nextX = cells[1]?.getBoundingClientRect?.();
      const nextY = cells[cols]?.getBoundingClientRect?.();
      const stepX = nextX ? (nextX.left - first.left) : (first.width + 2);
      const stepY = nextY ? (nextY.top - first.top) : (first.height + 2);
      const p = pointToCell({ left: first.left, top: first.top, stepX: stepX || first.width + 2, stepY: stepY || first.height + 2, cols, rows }, ev.clientX, ev.clientY);
      if (p) return p;
      return {
        x: Math.min(cols - 1, Math.max(0, Math.floor((ev.clientX - first.left) / (stepX || first.width + 2)))),
        y: Math.min(rows - 1, Math.max(0, Math.floor((ev.clientY - first.top) / (stepY || first.height + 2))))
      };
    };

    const onDragOver = (ev: DragEvent) => { ev.preventDefault(); ev.stopPropagation(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move'; grid.classList.add('drop-valid'); };
    const onDragLeave = () => grid.classList.remove('drop-valid');
    const onDrop = async (ev: DragEvent) => {
      ev.preventDefault(); ev.stopPropagation();
      grid.classList.remove('drop-valid');
      const id = resolveId(ev);
      if (!id) {
        warn('Trash drop: could not resolve item id');
        ui.notifications?.warn(this._t('ARPGINV.Trash.DropFailed', 'No se pudo mover el item a la papelera.'));
        return;
      }
      const cell = resolveCell(ev);
      await this.moveItemToTrash(id, cell.x, cell.y);
    };

    grid.addEventListener('dragenter', onDragOver);
    grid.addEventListener('dragover', onDragOver);
    grid.addEventListener('dragleave', onDragLeave);
    grid.addEventListener('drop', onDrop);
    root.addEventListener('dragenter', onDragOver);
    root.addEventListener('dragover', onDragOver);
    root.addEventListener('drop', onDrop);

    root.append(header, grid);
    return root;
  }

  _replaceHTML(element: HTMLElement, root: HTMLElement) {
    root.replaceChildren(element);
  }

  async close(options: any = {}) {
    if (!options.force && this.hasItems()) {
      const ok = await this.confirmCloseIfNeeded();
      if (!ok) return this;
      return super.close({ ...options, force: true });
    }
    return super.close(options);
  }

  setPosition(position: any = {}) {
    if (!(this as any).__arpgDocking) return (this as any).position;
    return super.setPosition(position);
  }

  async _onRender(context: any, options: any) {
    const proto: any = Object.getPrototypeOf(Object.getPrototypeOf(this));
    if (proto?._onRender) await proto._onRender.call(this, context, options);
    this.inventoryApp?._dockTrash?.();

    const header = (this.element as HTMLElement | null)?.querySelector('.window-header') as HTMLElement | null;
    if (header && !(this as any).__arpgHeaderPatched) {
      (this as any).__arpgHeaderPatched = true;
      const block = (ev: Event) => {
        if ((ev.target as HTMLElement | null)?.closest('button')) return;
        ev.stopPropagation();
      };
      header.addEventListener('pointerdown', block, true);
      header.addEventListener('mousedown', block, true);
      header.addEventListener('touchstart', block, true);
    }
  }
}
