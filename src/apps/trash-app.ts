import { MODULE_ID } from '../constants';
import { TRASH_ZONE_ID, getInventoryZone } from '../data/grid-model';
import { getActorInventory, getItemStack, isItemStackable } from '../data/inventory-service';
import { isInventoryItem } from '../data/inventory-items';
import { canEditInventory } from '../data/permissions';
import { deleteItems } from '../utils/item-updates';
import { pointToCell } from '../engine/grid-geometry';
import { playInventorySound } from '../utils/sound';
import { warn } from '../utils/logger';
import type { InventoryApp } from './inventory-app';

const CELL_SIZE = 34;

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

  get title() {
    return this._localize('ARPGINV.Trash.Title', 'Trash');
  }

  get editable() {
    return canEditInventory(game?.user, this.actor);
  }

  _localize(key: string, fallback: string) {
    try { return game.i18n?.localize?.(key) || fallback; } catch (_e) { return fallback; }
  }

  getItems() {
    const inv = getActorInventory(this.actor);
    const zone = getInventoryZone(inv, TRASH_ZONE_ID);
    const out: any[] = [];
    if (!zone) return out;
    for (const item of this.actor?.items ?? []) {
      if (!isInventoryItem(item)) continue;
      if (zone.placements?.[item.id]) out.push(item);
    }
    return out;
  }

  hasItems() {
    return this.getItems().length > 0;
  }

  async confirmCloseIfNeeded(): Promise<boolean> {
    if (!this.hasItems()) return true;
    const content = this._localize(
      'ARPGINV.Trash.ConfirmClose',
      'La papelera tiene items. Si cierras esta ventana se eliminarán. ¿Continuar?'
    );
    const confirmed = await (foundry as any).applications?.api?.DialogV2?.confirm?.({
      window: { title: this._localize('ARPGINV.Trash.ConfirmCloseTitle', 'Vaciar papelera') },
      content: `<p>${content}</p>`,
      rejectClose: false,
      modal: true
    }) ?? await (globalThis as any).Dialog?.confirm?.({
      title: this._localize('ARPGINV.Trash.ConfirmCloseTitle', 'Vaciar papelera'),
      content: `<p>${content}</p>`,
      yes: () => true,
      no: () => false,
      defaultYes: false
    });
    if (!confirmed) return false;
    await this.purgeItems({ confirm: false, silent: true });
    return true;
  }

  async purgeItems(opts: { confirm?: boolean; silent?: boolean } = {}) {
    const items = this.getItems();
    if (!items.length) return true;
    if (opts.confirm !== false) {
      const content = this._localize(
        'ARPGINV.Trash.ConfirmDelete',
        'Esto eliminará todos los items de la papelera. Esta acción no se puede deshacer. ¿Continuar?'
      );
      const confirmed = await (foundry as any).applications?.api?.DialogV2?.confirm?.({
        window: { title: this._localize('ARPGINV.Trash.ConfirmDeleteTitle', 'Eliminar items de la papelera') },
        content: `<p>${content}</p>`,
        rejectClose: false,
        modal: true
      }) ?? await (globalThis as any).Dialog?.confirm?.({
        title: this._localize('ARPGINV.Trash.ConfirmDeleteTitle', 'Eliminar items de la papelera'),
        content: `<p>${content}</p>`,
        yes: () => true,
        no: () => false,
        defaultYes: false
      });
      if (!confirmed) return false;
    }
    const ids = items.map((i) => String(i.id));
    await deleteItems(this.actor, ids);
    // Clean stale placements just in case hook timing leaves residue.
    try {
      const inv = getActorInventory(this.actor);
      if (inv?.trash?.placements) {
        let changed = false;
        for (const id of ids) { if (inv.trash.placements[id]) { delete inv.trash.placements[id]; changed = true; } }
        if (changed) await this.actor?.setFlag?.(MODULE_ID, 'inventory', inv);
      }
    } catch (_e) { /* best effort */ }
    if (!opts.silent) playInventorySound('place');
    this.render(true);
    this.inventoryApp?.render?.(true);
    return true;
  }

  async _renderHTML() {
    const root = document.createElement('div');
    root.className = 'arpg-trash__root';

    const header = document.createElement('div');
    header.className = 'arpg-trash__header';

    const hint = document.createElement('div');
    hint.className = 'arpg-trash__hint';
    hint.textContent = this._localize(
      'ARPGINV.Trash.Hint',
      'Arrastra items aquí. Doble clic para devolverlos al inventario.'
    );

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'arpg-trash__delete';
    del.title = this._localize('ARPGINV.Trash.DeleteAll', 'Eliminar todo');
    del.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
    del.disabled = !this.editable;
    del.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      await this.purgeItems({ confirm: true });
    });

    header.append(hint, del);

    const inv = getActorInventory(this.actor);
    const zone = getInventoryZone(inv, TRASH_ZONE_ID) ?? {
      capacity: { cols: 6, rows: 6 }, placements: {}
    };
    const cols = zone.capacity?.cols ?? 6;
    const rows = zone.capacity?.rows ?? 6;

    const grid = document.createElement('div');
    grid.className = 'arpginv-grid arpg-trash__grid';
    grid.style.gridTemplateColumns = `repeat(${cols}, ${CELL_SIZE}px)`;
    grid.style.gridTemplateRows = `repeat(${rows}, ${CELL_SIZE}px)`;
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
      const p = zone.placements?.[item.id];
      if (!p) continue;
      const el = document.createElement('div');
      el.className = `arpginv-item ${rarityClass(item)}`;
      el.draggable = this.editable;
      el.dataset.itemId = item.id;
      el.style.gridColumn = `${p.x + 1} / span ${p.w}`;
      el.style.gridRow = `${p.y + 1} / span ${p.h}`;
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
          const base = (this.inventoryApp as any)?._effectiveGrid?.(item, false) ?? { w: p.w, h: p.h };
          img.style.setProperty('--arpginv-rotate-width', `${base.w * CELL_SIZE}px`);
          img.style.setProperty('--arpginv-rotate-height', `${base.h * CELL_SIZE}px`);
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
        (this.inventoryApp as any).dragItemId = id;
        (this.inventoryApp as any)._lastDragItemId = id;
        (this.inventoryApp as any).dragSource = { kind: 'trash', zoneId: TRASH_ZONE_ID };
        (this.inventoryApp as any).dragRotated = !!p.rotated;
        (this.inventoryApp as any).dragSplit = null;
        ev.dataTransfer?.setData('text/plain', JSON.stringify({ id, uuid: item.uuid }));
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
      });
      el.addEventListener('dragend', () => (this.inventoryApp as any)?._endDrag?.());
      el.addEventListener('dblclick', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        await (this.inventoryApp as any)?._returnTrashItemToInventory?.(String(item.id));
      });

      grid.appendChild(el);
    }

    // --- Drop handling (robust) ---
    const resolveDraggedId = (ev: DragEvent): string => {
      const app: any = this.inventoryApp;
      const candidates: string[] = [];
      const push = (v: any) => {
        const s = String(v ?? '').trim();
        if (s) candidates.push(s);
      };
      push(app?.dragItemId);
      push(app?._lastDragItemId);

      const raw = String(ev.dataTransfer?.getData('text/plain') ?? '').trim();
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          push(parsed?.id);
          push(parsed?._id);
          push(parsed?.data?._id);
          // UUID forms
          const uuid = String(parsed?.uuid ?? '').trim();
          if (uuid) push(uuid.split('.').pop());
        } catch (_e) {
          if (!raw.includes('{')) {
            push(raw);
            if (raw.includes('.')) push(raw.split('.').pop());
          }
        }
      }

      // Also try Foundry's global helper if present (safe no-op outside Foundry)
      try {
        const getData = (globalThis as any).TextEditor?.getDragEventData;
        if (typeof getData === 'function') {
          const data = getData(ev);
          push(data?.id);
          push(data?._id);
          const uuid = String(data?.uuid ?? '').trim();
          if (uuid) push(uuid.split('.').pop());
        }
      } catch (_e) { /* ignore */ }

      for (const id of candidates) {
        if (this.actor?.items?.get?.(id)) return id;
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
      const p = pointToCell({
        left: first.left, top: first.top,
        stepX: stepX || (first.width + 2),
        stepY: stepY || (first.height + 2),
        cols, rows
      }, ev.clientX, ev.clientY);
      if (p) return p;
      const x = Math.min(cols - 1, Math.max(0, Math.floor((ev.clientX - first.left) / (stepX || (first.width + 2)))));
      const y = Math.min(rows - 1, Math.max(0, Math.floor((ev.clientY - first.top) / (stepY || (first.height + 2)))));
      return { x, y };
    };

    const handleDrop = async (ev: DragEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const draggedId = resolveDraggedId(ev);
      if (!draggedId) {
        warn('Trash drop ignored: could not resolve dragged item id', {
          dragItemId: (this.inventoryApp as any)?.dragItemId,
          lastDragItemId: (this.inventoryApp as any)?._lastDragItemId,
          plain: ev.dataTransfer?.getData?.('text/plain')
        });
        ui.notifications?.warn(this._localize('ARPGINV.Trash.DropFailed', 'No se pudo mover el item a la papelera.'));
        return;
      }
      const cell = resolveCell(ev);
      const ok = await (this.inventoryApp as any)?._moveItemToTrash?.(draggedId, cell.x, cell.y);
      if (!ok) {
        warn('Trash move returned false', { draggedId, cell });
      }
      this.render(true);
    };

    const handleDragOver = (ev: DragEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      grid.classList.add('drop-valid');
    };
    const handleDragLeave = () => { grid.classList.remove('drop-valid', 'drop-invalid'); };

    grid.addEventListener('dragover', handleDragOver);
    grid.addEventListener('dragleave', handleDragLeave);
    grid.addEventListener('drop', handleDrop);
    // Also accept drops on the whole window/root.
    root.addEventListener('dragover', handleDragOver);
    root.addEventListener('drop', handleDrop);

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
