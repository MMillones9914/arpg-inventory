import { MODULE_ID } from '../constants';
import { TRASH_ZONE_ID, getInventoryZone } from '../data/grid-model';
import { getActorInventory, getItemStack, isItemStackable, setActorInventory } from '../data/inventory-service';
import { isInventoryItem } from '../data/inventory-items';
import { canEditInventory } from '../data/permissions';
import { deleteItems, flushItemUpdates } from '../utils/item-updates';
import { pointToCell } from '../engine/grid-geometry';
import { createGridState, placeItem, removeItem } from '../engine/grid-engine';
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
  _dragOver = false;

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

  _localize(key: string, fallback: string) {
    try { return game.i18n?.localize?.(key) || fallback; } catch (e) { return fallback; }
  }

  _themeClass() {
    const theme = game?.settings?.get?.(MODULE_ID, 'theme');
    return `arpginv-theme--${['light', 'dark', 'highContrast'].includes(theme) ? theme : 'light'}`;
  }

  get editable() { return canEditInventory(game?.user, this.actor); }

  trashItemIds(inv?: any): string[] {
    const inventory = inv ?? getActorInventory(this.actor);
    const zone = getInventoryZone(inventory, TRASH_ZONE_ID);
    return Object.keys(zone?.placements ?? {}).filter((id) => !!zone.placements[id]);
  }

  hasItems(inv?: any): boolean {
    return this.trashItemIds(inv).length > 0;
  }

  async _saveInventory(inv: any): Promise<boolean> {
    const result = await setActorInventory(this.actor, inv);
    if (result.applied) return true;
    if (result.conflict) {
      ui?.notifications?.warn?.('Inventory changed elsewhere; reloaded your copy');
      this.inventoryApp?.render?.(true);
      this.render(true);
    }
    return false;
  }

  async purgeItems(confirm = true): Promise<boolean> {
    const inv = getActorInventory(this.actor);
    const ids = this.trashItemIds(inv);
    if (!ids.length) {
      ui?.notifications?.info?.(this._localize('ARPGINV.Trash.Empty', 'Trash is empty.'));
      return true;
    }
    if (confirm) {
      const DialogV2 = (foundry as any)?.applications?.api?.DialogV2;
      if (DialogV2?.confirm) {
        const ok = await DialogV2.confirm({
          window: { title: this._localize('ARPGINV.Trash.DeleteTitle', 'Delete trashed items') },
          content: `<p>${this._localize('ARPGINV.Trash.DeleteContent', 'Delete all {count} item(s) in the trash? This cannot be undone.').replace('{count}', String(ids.length))}</p>`
        });
        if (!ok) return false;
      }
    }
    const zone = getInventoryZone(inv, TRASH_ZONE_ID);
    for (const id of ids) delete zone.placements[id];
    if (!(await this._saveInventory(inv))) return false;
    await deleteItems(this.actor, ids);
    playInventorySound('place');
    this.inventoryApp?.render?.(true);
    this.render(true);
    return true;
  }

  async confirmCloseIfNeeded(): Promise<boolean> {
    if (!this.hasItems()) return true;
    const DialogV2 = (foundry as any)?.applications?.api?.DialogV2;
    if (DialogV2?.confirm) {
      const ok = await DialogV2.confirm({
        window: { title: this._localize('ARPGINV.Trash.CloseTitle', 'Trash has items') },
        content: `<p>${this._localize('ARPGINV.Trash.CloseContent', 'Closing the inventory will delete all items in the trash. Continue?')}</p>`
      });
      if (!ok) return false;
      await this.purgeItems(false);
      return true;
    }
    // Fallback: no dialog API, be safe and block close.
    ui?.notifications?.warn?.(this._localize('ARPGINV.Trash.CloseBlocked', 'Empty trash before closing.'));
    return false;
  }

  async _renderHTML() {
    const inv = getActorInventory(this.actor);
    const zone = getInventoryZone(inv, TRASH_ZONE_ID);
    const root = document.createElement('div');
    root.className = `arpginv-root arpg-trash__root ${this._themeClass()}`;

    const header = document.createElement('div');
    header.className = 'arpg-trash__header';
    const hint = document.createElement('div');
    hint.className = 'arpg-trash__hint';
    hint.textContent = this._localize(
      'ARPGINV.Trash.Hint',
      'Drop items here to stage them. Double-click to return them to your inventory.'
    );
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'arpg-trash__delete';
    del.innerHTML = '<i class="fa-solid fa-trash"></i>';
    del.title = this._localize('ARPGINV.Trash.DeleteBtn', 'Delete all items in trash');
    del.addEventListener('click', async (ev) => { ev.preventDefault(); await this.purgeItems(true); });
    header.append(hint, del);

    const grid = document.createElement('div');
    grid.className = 'arpginv-grid arpg-trash__grid';
    grid.style.gridTemplateColumns = `repeat(${zone.capacity.cols}, ${CELL_SIZE}px)`;
    grid.style.gridTemplateRows = `repeat(${zone.capacity.rows}, ${CELL_SIZE}px)`;
    grid.dataset.cols = String(zone.capacity.cols);
    grid.dataset.rows = String(zone.capacity.rows);

    for (let y = 0; y < zone.capacity.rows; y++) {
      for (let x = 0; x < zone.capacity.cols; x++) {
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
      el.setAttribute('role', 'button');
      el.title = item.name ?? '';
      if (item.img) {
        const img = document.createElement('img');
        img.className = 'arpginv-item__img';
        img.src = item.img;
        img.alt = item.name ?? '';
        if (p.rotated) {
          img.classList.add('arpginv-item__img--rotated');
          const base = (this.inventoryApp as any)._effectiveGrid?.(item, false) ?? { w: p.w, h: p.h };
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
        this.inventoryApp.dragItemId = item.id;
        this.inventoryApp.dragSource = { kind: 'trash', zoneId: TRASH_ZONE_ID };
        this.inventoryApp.dragRotated = !!p.rotated;
        this.inventoryApp.dragSplit = null;
        // Provide a resolvable payload too: if the drag ends before the target
        // drop handler reads dragItemId, the inventory can still find the item.
        ev.dataTransfer?.setData('text/plain', JSON.stringify({
          id: String(item.id), uuid: item.uuid, fromTrash: true
        }));
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
      });
      el.addEventListener('dragend', () => this.inventoryApp._endDrag?.());
      el.addEventListener('dblclick', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        await this.inventoryApp._returnTrashItemToInventory?.(String(item.id));
      });
      grid.appendChild(el);
    }

    const resolveDraggedId = (ev: DragEvent): string => {
      let id = String(this.inventoryApp?.dragItemId ?? this.inventoryApp?._lastDragItemId ?? '').trim();
      if (id && this.actor?.items?.get?.(id)) return id;
      const raw = String(ev.dataTransfer?.getData('text/plain') ?? '').trim();
      if (!raw) return '';
      try {
        const parsed = JSON.parse(raw);
        const candidate = String(parsed?.id ?? parsed?._id ?? parsed?.data?._id ?? '').trim();
        if (candidate && this.actor?.items?.get?.(candidate)) return candidate;
        // Foundry UUID payload
        const uuid = String(parsed?.uuid ?? '').trim();
        if (uuid) {
          const parts = uuid.split('.');
          const last = parts[parts.length - 1] ?? '';
          if (last && this.actor?.items?.get?.(last)) return last;
        }
      } catch (_e) {
        // plain id / uuid string
        if (!raw.includes('{')) {
          if (this.actor?.items?.get?.(raw)) return raw;
          const parts = raw.split('.');
          const last = parts[parts.length - 1] ?? '';
          if (last && this.actor?.items?.get?.(last)) return last;
        }
      }
      return '';
    };

    const resolveCell = (ev: DragEvent) => {
      const cells = [...grid.querySelectorAll('.arpginv-cell')] as HTMLElement[];
      if (!cells.length) return { x: 0, y: 0 };
      const first = cells[0].getBoundingClientRect();
      const nextX = (cells[1]?.getBoundingClientRect?.());
      const nextY = (cells[zone.capacity.cols]?.getBoundingClientRect?.());
      const stepX = nextX ? (nextX.left - first.left) : (first.width + 2);
      const stepY = nextY ? (nextY.top - first.top) : (first.height + 2);
      const p = pointToCell({
        left: first.left, top: first.top,
        stepX: stepX || (first.width + 2),
        stepY: stepY || (first.height + 2),
        cols: zone.capacity.cols, rows: zone.capacity.rows
      }, ev.clientX, ev.clientY);
      if (p) return p;
      // Clamp to nearest cell when dropped on padding/gap/border.
      const x = Math.min(zone.capacity.cols - 1, Math.max(0, Math.floor((ev.clientX - first.left) / (stepX || (first.width + 2)))));
      const y = Math.min(zone.capacity.rows - 1, Math.max(0, Math.floor((ev.clientY - first.top) / (stepY || (first.height + 2)))));
      return { x, y };
    };

    const handleDrop = async (ev: DragEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const draggedId = resolveDraggedId(ev);
      if (!draggedId) {
        warn('Trash drop ignored: could not resolve dragged item id');
        return;
      }
      const cell = resolveCell(ev);
      const ok = await this.inventoryApp._dropItemToZone?.(draggedId, TRASH_ZONE_ID, cell.x, cell.y);
      if (!ok) {
        // Fallback: try first free cell (handles stale source/rotation edge cases).
        const ok2 = await this.inventoryApp._returnItemToZone?.(draggedId, TRASH_ZONE_ID);
        if (!ok2) ui.notifications?.warn(this._localize('ARPGINV.Trash.DropFailed', 'Could not move item to trash.'));
      }
      this.render(true);
    };

    grid.addEventListener('dragover', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
    grid.addEventListener('drop', handleDrop);
    root.addEventListener('dragover', (ev) => { ev.preventDefault(); });
    root.addEventListener('drop', handleDrop);

    root.append(header, grid);
    return root;
  }

  _replaceHTML(element: HTMLElement, root: HTMLElement) {
    root.replaceChildren(element);
  }

  async close(options: any = {}) {
    // When closed directly, behave like inventory close guard.
    if (!options.force && this.hasItems()) {
      const ok = await this.confirmCloseIfNeeded();
      if (!ok) return this;
      return super.close({ ...options, force: true });
    }
    return super.close(options);
  }

  setPosition(position: any = {}) {
    // Ignore Foundry's regular drag positioning; only the inventory dock pass
    // may move this window.
    if (!(this as any).__arpgDocking) return (this as any).position;
    return super.setPosition(position);
  }

  async _onRender(context: any, options: any) {
    const proto: any = Object.getPrototypeOf(Object.getPrototypeOf(this));
    if (proto?._onRender) await proto._onRender.call(this, context, options);
    this.inventoryApp?._dockTrash?.();

    // Block header dragging without disabling the close button.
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
