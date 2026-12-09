import { MODULE_ID } from '../constants';
import { TRASH_ZONE_ID, getInventoryZone, removeItemFromInventory } from '../data/grid-model';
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

// Module-level drag fallback (same browser runtime, no Foundry globals).
let draggedItemId: string | null = null;
export function setCurrentDraggedItemId(id: string | null) {
  draggedItemId = id ? String(id) : null;
}
export function getCurrentDraggedItemId() {
  return draggedItemId;
}

function rarityClass(item: any) {
  const raw = String(item?.system?.rarity ?? item?.rarity ?? 'common');
  const slug = raw.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `arpginv-rarity--${slug || 'common'}`;
}

async function confirmDialog(title: string, content: string): Promise<boolean> {
  const DialogV2 = (foundry as any)?.applications?.api?.DialogV2;
  if (DialogV2?.confirm) {
    try {
      const result = await DialogV2.confirm({
        window: { title },
        content: `<p>${content}</p>`,
        rejectClose: false,
        modal: true
      });
      return result === true;
    } catch (_e) {
      // fall through
    }
  }
  return window.confirm(`${title}\n\n${content.replace(/<[^>]+>/g, '')}`);
}

export class TrashApp extends foundry.applications.api.ApplicationV2 {
  actor: any;
  inventoryApp: InventoryApp;
  _boundDropEl: HTMLElement | null = null;
  _docDragOver: ((ev: DragEvent) => void) | null = null;
  _docDrop: ((ev: DragEvent) => void) | null = null;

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
  get editable() { return canEditInventory((game as any)?.user, this.actor); }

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
    const ok = await confirmDialog(
      this._t('ARPGINV.Trash.ConfirmCloseTitle', 'Vaciar papelera'),
      this._t('ARPGINV.Trash.ConfirmClose', 'La papelera tiene items. Si cierras esta ventana se eliminarán. ¿Continuar?')
    );
    if (!ok) return false;
    await this.purgeItems({ confirm: false, silent: true });
    return true;
  }

  async purgeItems(opts: { confirm?: boolean; silent?: boolean } = {}) {
    const items = this.getItems();
    if (!items.length) return true;
    if (opts.confirm !== false) {
      const ok = await confirmDialog(
        this._t('ARPGINV.Trash.ConfirmDeleteTitle', 'Eliminar items de la papelera'),
        this._t('ARPGINV.Trash.ConfirmDelete', 'Esto eliminará todos los items de la papelera. Esta acción no se puede deshacer. ¿Continuar?')
      );
      if (!ok) return false;
    }
    const ids = items.map((i) => String(i.id));
    await deleteItems(this.actor, ids);
    // Cleanup stale placements.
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

  async moveItemToTrash(itemId: string, x?: number, y?: number): Promise<boolean> {
    if (!this.editable) {
      ui.notifications?.warn(this._t('ARPGINV.Trash.DropFailed', 'No se pudo mover el item a la papelera.'));
      return false;
    }
    return withInventoryBatch(async () => {
      const id = String(itemId ?? '').trim();
      const item = this.actor?.items?.get?.(id);
      if (!id || !item || !isInventoryItem(item)) {
        warn('Trash: invalid item', { id });
        ui.notifications?.warn(this._t('ARPGINV.Trash.DropFailed', 'No se pudo mover el item a la papelera.'));
        return false;
      }

      const inv = getActorInventory(this.actor);
      if (!inv?.trash) {
        warn('Trash: missing trash zone');
        ui.notifications?.warn(this._t('ARPGINV.Trash.DropFailed', 'No se pudo mover el item a la papelera.'));
        return false;
      }
      const trash = inv.trash;
      const cols = Number(trash.capacity?.cols) || 6;
      const rows = Number(trash.capacity?.rows) || 6;

      const prev = this._snapshotLocation(inv, id);
      removeItemFromInventory(inv, id);

      // Build state from remaining trash placements.
      let state = createGridState(cols, rows);
      for (const [pid, raw] of Object.entries(trash.placements ?? {})) {
        if (!raw) continue;
        const p: any = raw;
        const it = this.actor?.items?.get?.(pid);
        const base = it ? getItemGrid(it) : { w: p.w ?? 1, h: p.h ?? 1, rotatable: false };
        const token = { id: pid, grid: { w: p.w ?? base.w, h: p.h ?? base.h, rotatable: true }, stack: p.stack ?? (it ? getItemStack(it) : { current: 1, max: 1 }), stackKey: p.stackKey ?? it?.name ?? pid };
        const placed = placeItem(state, token, p.x ?? 0, p.y ?? 0, false);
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
      const saved = await this._saveInventoryWithRetry(inv);
      if (!saved) {
        warn('Trash: save failed/conflict');
        ui.notifications?.warn(this._t('ARPGINV.Trash.DropFailed', 'No se pudo mover el item a la papelera.'));
        return false;
      }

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

  async _saveInventoryWithRetry(inv: any): Promise<boolean> {
    let result = await setActorInventory(this.actor, inv);
    if (result?.applied) return true;
    if (result?.conflict) {
      const fresh = getActorInventory(this.actor);
      if (fresh?.trash && inv?.trash) {
        fresh.trash.placements = { ...(inv.trash.placements ?? {}) };
        for (const id of Object.keys(fresh.trash.placements)) {
          const p = fresh.trash.placements[id];
          if (!p) { delete fresh.trash.placements[id]; continue; }
          if (fresh.placements?.[id]) delete fresh.placements[id];
          for (const c of fresh.containers ?? []) { if (c.placements?.[id]) delete c.placements[id]; }
          for (const slot of Object.keys(fresh.equipment ?? {})) { if (String(fresh.equipment[slot]) === id) fresh.equipment[slot] = null; }
          for (const setId of ['I', 'II'] as const) {
            const set = (fresh.weaponSets?.sets as any)?.[setId];
            for (const slot of ['mainhand', 'offhand'] as const) { if (String(set?.[slot] ?? '') === id) set[slot] = null; }
          }
        }
      }
      result = await setActorInventory(this.actor, fresh, { force: true });
      return !!result?.applied;
    }
    return false;
  }

  _snapshotLocation(inv: any, itemId: string) {
    const loc: any = { kind: null, zoneId: null, placement: null, equipmentSlot: null, weapon: null };
    for (const [slot, val] of Object.entries(inv.equipment ?? {})) {
      if (String(val ?? '') === itemId) { loc.kind = 'equipment'; loc.equipmentSlot = slot; }
    }
    for (const setId of ['I', 'II'] as const) {
      const set = (inv.weaponSets?.sets as any)?.[setId];
      for (const slot of ['mainhand', 'offhand'] as const) {
        if (String(set?.[slot] ?? '') === itemId) loc.weapon = { setId, slot };
      }
    }
    if (inv.placements?.[itemId]) { loc.kind = 'main'; loc.zoneId = 'main'; loc.placement = { ...inv.placements[itemId] }; }
    if (inv.trash?.placements?.[itemId]) { loc.kind = 'trash'; loc.zoneId = 'trash'; loc.placement = { ...inv.trash.placements[itemId] }; }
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
      else inv.placements[itemId] = snap.placement ?? null;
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
    return withInventoryBatch(async () => {
      const id = String(itemId ?? '').trim();
      const item = this.actor?.items?.get?.(id);
      if (!id || !item) return false;

      const inv = getActorInventory(this.actor);
      const trash = getInventoryZone(inv, TRASH_ZONE_ID);
      if (!trash?.placements?.[id]) return false;

      const prev = this._snapshotLocation(inv, id);
      removeItemFromInventory(inv, id);

      const main = getInventoryZone(inv, 'main');
      if (!main) { this._restoreLocation(inv, id, prev); return false; }
      const state = this._buildZoneState(main);
      const grid = getItemGrid(item);
      const token = { id, grid, stack: getItemStack(item), stackKey: item.name ?? id };
      const spot = findFirstAvailable(state, grid, false);
      if (!spot) {
        trash.placements[id] = prev.placement ?? { x: 0, y: 0, w: grid.w, h: grid.h, rotated: false, stack: getItemStack(item) };
        ui.notifications?.warn(this._t('ARPGINV.Trash.NoSpace', 'No hay espacio en el inventario principal.'));
        playInventorySound('invalid');
        this.render(true);
        return false;
      }
      const placed = placeItem(state, token, spot.x, spot.y, false);
      if (!placed) { trash.placements[id] = prev.placement ?? null; return false; }
      main.placements = placed.placements;

      const saved = await this._saveInventoryWithRetry(inv);
      if (!saved) return false;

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
    });
  }

  _buildZoneState(zone: any) {
    let state = createGridState(Number(zone.capacity?.cols) || 1, Number(zone.capacity?.rows) || 1);
    for (const [pid, raw] of Object.entries(zone.placements ?? {})) {
      if (!raw) continue;
      const p: any = raw;
      const it = this.actor?.items?.get?.(pid);
      const base = it ? getItemGrid(it) : { w: p.w ?? 1, h: p.h ?? 1, rotatable: false };
      const token = { id: pid, grid: { w: p.w ?? base.w, h: p.h ?? base.h, rotatable: true }, stack: p.stack ?? (it ? getItemStack(it) : { current: 1, max: 1 }), stackKey: p.stackKey ?? it?.name ?? pid };
      const placed = placeItem(state, token, p.x ?? 0, p.y ?? 0, false);
      if (placed) {
        state = placed;
        state.placements[pid] = { ...state.placements[pid], rotated: !!p.rotated, stack: token.stack, stackKey: token.stackKey };
      }
    }
    return state;
  }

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
        setCurrentDraggedItemId(id);
        const app: any = this.inventoryApp;
        if (app) { app.dragItemId = id; app._lastDragItemId = id; app.dragSource = { kind: 'trash', zoneId: TRASH_ZONE_ID }; app.dragRotated = !!p.rotated; app.dragSplit = null; }
        ev.dataTransfer?.setData('text/plain', id);
        try { ev.dataTransfer?.setData('application/json', JSON.stringify({ id, type: 'Item' })); } catch (_e) {}
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
      });
      el.addEventListener('dragend', () => {
        setTimeout(() => setCurrentDraggedItemId(null), 300);
        (this.inventoryApp as any)?._endDrag?.();
      });
      el.addEventListener('dblclick', async (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        await this.returnItemToInventory(String(item.id));
      });

      grid.appendChild(el);
    }

    root.append(header, grid);
    return root;
  }

  _resolveDropId(ev: DragEvent): string {
    const app: any = this.inventoryApp;
    const candidates: string[] = [];
    const push = (v: any) => {
      const s = String(v ?? '').trim();
      if (s) candidates.push(s);
    };

    push(getCurrentDraggedItemId());
    push(app?.dragItemId);
    push(app?._lastDragItemId);

    // dataTransfer plain
    const plain = String(ev.dataTransfer?.getData('text/plain') ?? '').trim();
    if (plain) {
      if (plain.startsWith('{')) {
        try {
          const j = JSON.parse(plain);
          push(j?.id);
          push(j?._id);
          push(j?.data?._id);
          if (j?.uuid) {
            const uuid = String(j.uuid);
            push(uuid.split('.').pop());
            // Actor.<id>.Item.<id>
            const m = uuid.match(/Item\.([^\.]+)$/);
            if (m) push(m[1]);
          }
        } catch (_e) { /* ignore */ }
      } else {
        push(plain);
        if (plain.includes('.')) {
          push(plain.split('.').pop());
          const m = plain.match(/Item\.([^\.]+)$/);
          if (m) push(m[1]);
        }
      }
    }

    // dataTransfer json
    const json = String(ev.dataTransfer?.getData('application/json') ?? '').trim();
    if (json.startsWith('{')) {
      try {
        const j = JSON.parse(json);
        push(j?.id);
        push(j?._id);
        push(j?.data?._id);
        if (j?.uuid) {
          const uuid = String(j.uuid);
          push(uuid.split('.').pop());
          const m = uuid.match(/Item\.([^\.]+)$/);
          if (m) push(m[1]);
        }
      } catch (_e) { /* ignore */ }
    }

    for (const c of candidates) {
      if (this.actor?.items?.get?.(c)) return c;
    }
    return '';
  }

  _resolveDropCell(ev: DragEvent) {
    const el = this.element as HTMLElement | null;
    const grid = el?.querySelector('.arpg-trash__grid') as HTMLElement | null;
    if (!grid) return { x: 0, y: 0 };
    const cols = Number(grid.dataset.cols) || 6;
    const rows = Number(grid.dataset.rows) || 6;
    const cells = [...grid.querySelectorAll('.arpginv-cell')] as HTMLElement[];
    if (!cells.length) return { x: 0, y: 0 };
    const first = cells[0].getBoundingClientRect();
    const nextX = cells[1]?.getBoundingClientRect?.();
    const nextY = cells[cols]?.getBoundingClientRect?.();
    const stepX = nextX ? (nextX.left - first.left) : (first.width + 2);
    const stepY = nextY ? (nextY.top - first.top) : (first.height + 2);
    const p = pointToCell({
      left: first.left, top: first.top,
      stepX: stepX || (first.width + 2),
      stepY: stepY || (first.height + 2),
      cols, rows
    }, ev.clientX, ev.clientY);
    if (p) return p;
    return {
      x: Math.min(cols - 1, Math.max(0, Math.floor((ev.clientX - first.left) / (stepX || (first.width + 2))))),
      y: Math.min(rows - 1, Math.max(0, Math.floor((ev.clientY - first.top) / (stepY || (first.height + 2)))))
    };
  }

  _replaceHTML(element: HTMLElement, root: HTMLElement) {
    root.replaceChildren(element);
  }

  setPosition(position: any = {}) {
    if (!(this as any).__arpgDocking) return (this as any).position;
    return super.setPosition(position);
  }

  async _onRender(context: any, options: any) {
    const proto: any = Object.getPrototypeOf(Object.getPrototypeOf(this));
    if (proto?._onRender) await proto._onRender.call(this, context, options);
    this.inventoryApp?._dockTrash?.();

    const el = this.element as HTMLElement | null;
    if (!el) return;

    const pointInside = (ev: DragEvent) => {
      const r = el.getBoundingClientRect();
      return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    };

    const doDrop = async (ev: DragEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      (ev as any).stopImmediatePropagation?.();
      el.querySelector('.arpg-trash__grid')?.classList.remove('drop-valid');
      const id = this._resolveDropId(ev);
      if (!id) {
        warn('Trash drop: could not resolve item id', {
          plain: ev.dataTransfer?.getData('text/plain'),
          json: ev.dataTransfer?.getData('application/json'),
          types: Array.from(ev.dataTransfer?.types ?? []),
          shared: getCurrentDraggedItemId(),
          appDragId: (this.inventoryApp as any)?.dragItemId,
          lastDragId: (this.inventoryApp as any)?._lastDragItemId
        });
        ui.notifications?.warn(this._t('ARPGINV.Trash.DropFailed', 'No se pudo mover el item a la papelera.'));
        return;
      }
      const cell = this._resolveDropCell(ev);
      await this.moveItemToTrash(id, cell.x, cell.y);
    };
    const onDragOver = (ev: DragEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      el.querySelector('.arpg-trash__grid')?.classList.add('drop-valid');
    };

    // Bind on the full window element (capture) once.
    if (this._boundDropEl !== el) {
      this._boundDropEl = el;
      el.addEventListener('dragenter', onDragOver, true);
      el.addEventListener('dragover', onDragOver, true);
      el.addEventListener('drop', doDrop as any, true);
    }

    // Also bind on current rendered inner nodes every render (they get replaced).
    const root = el.querySelector('.arpg-trash__root') as HTMLElement | null;
    const grid = el.querySelector('.arpg-trash__grid') as HTMLElement | null;
    const content = el.querySelector('.window-content') as HTMLElement | null;
    for (const node of [content, root, grid]) {
      if (!node || (node as any).__trashDropBound) continue;
      (node as any).__trashDropBound = true;
      node.addEventListener('dragenter', onDragOver);
      node.addEventListener('dragover', onDragOver);
      node.addEventListener('drop', doDrop as any);
    }

    // Document-level capture fallback: catches drops even if another window/layer
    // intercepts bubbling. Only acts when pointer is over this trash window.
    if (!this._docDrop) {
      this._docDragOver = (ev: DragEvent) => {
        if (!this.rendered || !pointInside(ev)) return;
        ev.preventDefault();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      };
      this._docDrop = (ev: DragEvent) => {
        if (!this.rendered || !pointInside(ev)) return;
        void doDrop(ev);
      };
      document.addEventListener('dragover', this._docDragOver, true);
      document.addEventListener('drop', this._docDrop, true);
    }

    // Block header dragging (keep close button).
    const header = el.querySelector('.window-header') as HTMLElement | null;
    if (header && !(header as any).__arpgHeaderPatched) {
      (header as any).__arpgHeaderPatched = true;
      const block = (ev: Event) => {
        if ((ev.target as HTMLElement | null)?.closest('button, a, input, [data-action]')) return;
        ev.stopPropagation();
      };
      header.addEventListener('pointerdown', block, true);
      header.addEventListener('mousedown', block, true);
      header.addEventListener('touchstart', block, true);
    }
  }

  async close(options: any = {}) {
    if (this._docDragOver) document.removeEventListener('dragover', this._docDragOver, true);
    if (this._docDrop) document.removeEventListener('drop', this._docDrop, true);
    this._docDragOver = null;
    this._docDrop = null;
    if (!options.force && this.hasItems()) {
      const ok = await this.confirmCloseIfNeeded();
      if (!ok) return this;
      return super.close({ ...options, force: true });
    }
    return super.close(options);
  }
}
