import { TRASH_ZONE_ID, findItemLocation, getInventoryZone } from '../data/grid-model';
import { getActorInventory, getItemGrid, getItemStack } from '../data/inventory-service';
import { isInventoryItem } from '../data/inventory-items';
import { canEditInventory } from '../data/permissions';
import { deleteItems } from '../utils/item-updates';
import { withInventoryBatch } from '../utils/inventory-batch';
import { playInventorySound } from '../utils/sound';
import { placeOrStack, removeItem } from '../engine/grid-engine';
import type { InventoryApp } from './inventory-app';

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
      // Fall through to the native confirm.
    }
  }
  try {
    return window.confirm(`${title}\n\n${content.replace(/<[^>]+>/g, '')}`);
  } catch (_e) {
    return false;
  }
}

/**
 * Real trash window. The 6x6 grid is built by InventoryApp so it shares the
 * exact same placement, stacking and drag/drop logic as the main inventory.
 * Items placed here stay in the persisted `trash` zone and are deleted when
 * the user confirms the trash button or closes the window with items inside.
 */
export class TrashApp extends foundry.applications.api.ApplicationV2 {
  actor: any;
  inventoryApp: InventoryApp;
  _boundElement: HTMLElement | null = null;
  _onDragOverWindow: ((ev: DragEvent) => void) | null = null;
  _onDropWindow: ((ev: DragEvent) => void) | null = null;
  _onDocDragOver: ((ev: DragEvent) => void) | null = null;
  _onDocDrop: ((ev: DragEvent) => void) | null = null;
  _keyHandler: ((ev: KeyboardEvent) => void) | null = null;

  constructor(options: any = {}) {
    super(options);
    this.actor = options.actor ?? null;
    this.inventoryApp = options.inventoryApp;
  }

  static DEFAULT_OPTIONS = {
    id: 'arpg-inventory-trash',
    classes: ['arpg-inventory', 'arpg-trash-window'],
    window: { title: 'Trash', resizable: false, minimizable: false },
    position: { width: 252, height: 320 }
  };

  get title() {
    return this._t('ARPGINV.Trash.Title', 'Papelera');
  }

  get editable() {
    return canEditInventory((game as any)?.user, this.actor);
  }

  _t(key: string, fallback: string) {
    try {
      return (game as any).i18n?.localize?.(key) || fallback;
    } catch (_e) {
      return fallback;
    }
  }

  _themeClass() {
    try {
      const theme = (game as any)?.settings?.get?.('arpg-inventory', 'theme');
      return `arpginv-theme--${['light', 'dark', 'highContrast'].includes(theme) ? theme : 'light'}`;
    } catch (_e) {
      return 'arpginv-theme--light';
    }
  }

  getItems(): any[] {
    const inv = getActorInventory(this.actor);
    const zone = getInventoryZone(inv, TRASH_ZONE_ID);
    if (!zone) return [];
    return [...(this.actor?.items ?? [])].filter(
      (item: any) => isInventoryItem(item) && !!zone.placements?.[String(item.id)]
    );
  }

  hasItems() {
    return this.getItems().length > 0;
  }

  /** Called by the inventory window when it closes while this window is open. */
  async confirmCloseIfNeeded(): Promise<boolean> {
    if (!this.editable) return true;
    if (!this.hasItems()) return true;
    const ok = await confirmDialog(
      this._t('ARPGINV.Trash.CloseTitle', 'Cerrar papelera'),
      this._t(
        'ARPGINV.Trash.CloseContent',
        'La papelera todavía tiene items. Si la cierras, esos items se eliminarán. ¿Quieres borrarlos y cerrar?'
      )
    );
    if (!ok) return false;
    await this.purgeItems({ confirm: false, silent: true });
    return true;
  }

  /** Delete every item currently inside the trash zone. */
  async purgeItems(opts: { confirm?: boolean; silent?: boolean } = {}): Promise<boolean> {
    if (!this.editable) return false;
    const items = this.getItems();
    if (!items.length) {
      if (!opts.silent) ui.notifications?.info?.(this._t('ARPGINV.Trash.Empty', 'La papelera está vacía.'));
      return true;
    }
    if (opts.confirm !== false) {
      const content = this._t(
        'ARPGINV.Trash.DeleteContent',
        'Esto eliminará {count} item(s) de la papelera. Esta acción no se puede deshacer. ¿Continuar?'
      ).replace('{count}', String(items.length));
      const ok = await confirmDialog(
        this._t('ARPGINV.Trash.DeleteTitle', 'Eliminar items de la papelera'),
        content
      );
      if (!ok) return false;
    }

    const ids = items.map((item) => String(item.id));
    await withInventoryBatch(async () => {
      // Delete first: syncing before deleting would let the Foundry document
      // scan re-add the items to the inventory.
      await deleteItems(this.actor, ids);
      const inv = getActorInventory(this.actor);
      if (inv?.trash?.placements) {
        for (const id of ids) delete inv.trash.placements[id];
      }
      await this.inventoryApp?._saveInventory?.(inv);
    });

    if (!opts.silent) playInventorySound('place');
    this.render(true);
    this.inventoryApp?.render?.(true);
    return true;
  }

  /** Move any owned item into the trash (used by fallback drops and padding drops). */
  async moveItemToTrash(itemId: string, x = -1, y = -1): Promise<boolean> {
    if (!this.editable) return false;
    const app = this.inventoryApp;
    const id = String(itemId ?? '').trim();
    const item = this.actor?.items?.get?.(id);
    if (!app || !id || !item) return false;

    const inv = getActorInventory(this.actor);
    const trash = getInventoryZone(inv, TRASH_ZONE_ID);
    if (!trash) return false;

    app.dragItemId = id;
    app._lastDragItemId = id;
    app.dragSource = findItemLocation(inv, id);
    app.dragRotated = false;
    app.dragSplit = null;
    app._markDragHandled?.();

    const hasCell = Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0;
    if (!hasCell) {
      // Dropped on the window header/padding: let the engine find a free cell.
      return app._moveItemToZone(id, TRASH_ZONE_ID);
    }

    // If the exact cell is occupied by a different item, fall back to the first
    // available cell instead of rejecting the drop (small 6x6 grid).
    const state = app._buildEngineState(trash);
    const working = removeItem(state, id);
    const token = { id, grid: getItemGrid(item), stack: getItemStack(item), stackKey: item.name ?? id };
    const fits = !!placeOrStack(working, token, x, y, false);
    if (!fits) return app._moveItemToZone(id, TRASH_ZONE_ID);
    return app._placeDraggedInZone(TRASH_ZONE_ID, x, y);
  }

  /** Put one trashed item back in the first free cell of the main inventory. */
  async returnItemToInventory(itemId: string): Promise<boolean> {
    if (!this.editable) return false;
    const app = this.inventoryApp;
    const id = String(itemId ?? '').trim();
    if (!app || !id) return false;
    app.dragItemId = id;
    app._lastDragItemId = id;
    app.dragSource = { kind: 'trash', zoneId: TRASH_ZONE_ID };
    app.dragRotated = false;
    app.dragSplit = null;
    app._markDragHandled?.();
    const ok = await app._moveItemToZone(id, 'main');
    if (ok) this.render(true);
    return ok;
  }

  async returnAllItems(): Promise<boolean> {
    const ids = this.getItems().map((item) => String(item.id));
    let moved = 0;
    for (const id of ids) {
      // eslint-disable-next-line no-await-in-loop
      if (await this.returnItemToInventory(id)) moved++;
    }
    this.render(true);
    this.inventoryApp?.render?.(true);
    return moved > 0;
  }

  _cellFromPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const grid = (this.element as HTMLElement | null)?.querySelector<HTMLElement>('.arpginv-grid');
    if (!grid) return null;
    return this.inventoryApp?._cellFromPoint?.(grid, clientX, clientY) ?? null;
  }

  _activeDragId(): string {
    const app: any = this.inventoryApp;
    const id = String(app?.dragItemId ?? app?._lastDragItemId ?? '').trim();
    return id && this.actor?.items?.get?.(id) ? id : '';
  }

  _resolveDropId(ev: DragEvent): string {
    const app: any = this.inventoryApp;
    const candidates: string[] = [];
    const push = (value: any) => {
      const text = String(value ?? '').trim();
      if (text && !candidates.includes(text)) candidates.push(text);
    };

    push(this._activeDragId());
    push(app?.dragItemId);
    push(app?._lastDragItemId);

    const addText = (raw: string) => {
      if (!raw) return;
      if (raw.startsWith('{')) {
        try {
          const json = JSON.parse(raw);
          push(json?.id);
          push(json?._id);
          push(json?.data?._id);
          const uuid = String(json?.uuid ?? '');
          if (uuid) {
            push(uuid.split('.').pop());
            const match = uuid.match(/Item\.([^\.]+)$/);
            if (match) push(match[1]);
          }
        } catch (_e) { /* not json */ }
      } else {
        push(raw);
        const match = raw.match(/Item\.([^\.]+)$/);
        if (match) push(match[1]);
        else if (raw.includes('.')) push(raw.split('.').pop());
      }
    };

    try {
      addText(String(ev.dataTransfer?.getData('text/plain') ?? ''));
    } catch (_e) { /* ignore */ }
    try {
      addText(String(ev.dataTransfer?.getData('application/json') ?? ''));
    } catch (_e) { /* ignore */ }

    return candidates.find((id) => !!this.actor?.items?.get?.(id)) ?? '';
  }

  _replaceHTML(result: HTMLElement, content: HTMLElement) {
    content.replaceChildren(result);
  }

  async _renderHTML() {
    const root = document.createElement('div');
    root.className = `arpg-trash__root ${this._themeClass()}`;

    const header = document.createElement('div');
    header.className = 'arpg-trash__header';

    const hint = document.createElement('div');
    hint.className = 'arpg-trash__hint';
    hint.textContent = this._t(
      'ARPGINV.Trash.Hint',
      'Arrastra items aquí. Doble clic devuelve uno al inventario.'
    );
    header.appendChild(hint);

    const actions = document.createElement('div');
    actions.className = 'arpg-trash__actions';

    const returnAll = document.createElement('button');
    returnAll.type = 'button';
    returnAll.className = 'arpg-trash__btn';
    returnAll.title = this._t('ARPGINV.Trash.ReturnAll', 'Devolver todo al inventario');
    returnAll.setAttribute('aria-label', returnAll.title);
    returnAll.innerHTML = '<i class="fa-solid fa-rotate-left"></i>';
    returnAll.disabled = !this.editable || !this.hasItems();
    returnAll.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      await this.returnAllItems();
    });
    actions.appendChild(returnAll);

    const deleteAll = document.createElement('button');
    deleteAll.type = 'button';
    deleteAll.className = 'arpg-trash__btn arpg-trash__delete';
    deleteAll.title = this._t('ARPGINV.Trash.DeleteAll', 'Eliminar todos los items');
    deleteAll.setAttribute('aria-label', deleteAll.title);
    deleteAll.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
    deleteAll.disabled = !this.editable || !this.hasItems();
    deleteAll.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      await this.purgeItems({ confirm: true });
    });
    actions.appendChild(deleteAll);
    header.appendChild(actions);
    root.appendChild(header);

    const inv = getActorInventory(this.actor);
    const zone = getInventoryZone(inv, TRASH_ZONE_ID) ?? {
      id: TRASH_ZONE_ID,
      name: 'Trash',
      capacity: { mode: 'grid', cols: 6, rows: 6, maxWeight: 0 },
      placements: {}
    };

    // Reuse the exact inventory grid builder: same placement, stacking, drag
    // preview, native drops and id resolution as the main inventory.
    const grid = this.inventoryApp._buildGridElement(zone as any, inv, TRASH_ZONE_ID, false);
    grid.classList.add('arpg-trash__grid');
    root.appendChild(grid);

    root.addEventListener('dblclick', (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-item-id]');
      if (!target) return;
      ev.preventDefault();
      ev.stopPropagation();
      void this.returnItemToInventory(String(target.dataset.itemId));
    });

    return root;
  }

  _detachDocumentListeners() {
    if (this._onDocDragOver) document.removeEventListener('dragover', this._onDocDragOver, true);
    if (this._onDocDrop) document.removeEventListener('drop', this._onDocDrop, true);
    this._onDocDragOver = null;
    this._onDocDrop = null;
  }

  _detachKeyHandler() {
    if (this._keyHandler) {
      document.removeEventListener('keydown', this._keyHandler, true);
      this._keyHandler = null;
    }
  }

  async _onRender(context: any, options: any) {
    const proto: any = Object.getPrototypeOf(Object.getPrototypeOf(this));
    if (proto?._onRender) await proto._onRender.call(this, context, options);

    const el = this.element as HTMLElement | null;
    if (!el) return;
    el.classList.remove('arpginv-theme--light', 'arpginv-theme--dark', 'arpginv-theme--high-contrast');
    el.classList.add(this._themeClass());
    this.inventoryApp?._markTrashWindowRendered?.(this);
    this.inventoryApp?._dockTrash?.();

    // Re-bind document-level listeners every render so they always target the
    // current window element/content (render may replace inner nodes).
    this._detachDocumentListeners();
    this._detachKeyHandler();

    const pointInside = (ev: DragEvent) => {
      const r = el.getBoundingClientRect();
      return ev.clientX >= r.left && ev.clientX <= r.right
        && ev.clientY >= r.top && ev.clientY <= r.bottom;
    };

    const comesFromGrid = (ev: DragEvent) => {
      const target = ev.target as HTMLElement | null;
      return !!target?.closest?.('.arpginv-grid');
    };

    const doDrop = async (ev: DragEvent) => {
      if (!pointInside(ev)) return false;
      // Over the grid: let the shared inventory grid drop handler run, which
      // gives precise cell placement, stacking preview and validation.
      if (comesFromGrid(ev)) return false;
      const id = this._resolveDropId(ev);
      if (!id) return false;
      ev.preventDefault();
      ev.stopPropagation();
      (ev as any).stopImmediatePropagation?.();
      this.inventoryApp?._markDragHandled?.();
      const cell = this._cellFromPoint(ev.clientX, ev.clientY);
      await this.moveItemToTrash(id, cell?.x ?? -1, cell?.y ?? -1);
      return true;
    };

    const onDragOver = (ev: DragEvent) => {
      if (!pointInside(ev)) return;
      if (!this._activeDragId() && !this._resolveDropId(ev)) return;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      if (comesFromGrid(ev)) return;
      ev.stopPropagation();
      (el.querySelector('.arpg-trash__grid') as HTMLElement | null)?.classList.add('drop-valid');
    };

    const clearHighlight = () => {
      (el.querySelector('.arpg-trash__grid') as HTMLElement | null)?.classList.remove('drop-valid');
    };

    if (this._boundElement !== el) {
      this._boundElement = el;
      this._onDragOverWindow = onDragOver;
      this._onDropWindow = (ev: DragEvent) => { void doDrop(ev); };
      el.addEventListener('dragover', onDragOver, true);
      el.addEventListener('dragleave', clearHighlight);
      el.addEventListener('drop', this._onDropWindow, true);
    }

    // Document-level fallback in case another layer/window swallows the event.
    this._onDocDragOver = (ev: DragEvent) => {
      if (!this.rendered || !pointInside(ev)) return;
      onDragOver(ev);
    };
    this._onDocDrop = (ev: DragEvent) => {
      if (!this.rendered || !pointInside(ev)) return;
      void doDrop(ev);
    };
    document.addEventListener('dragover', this._onDocDragOver, true);
    document.addEventListener('drop', this._onDocDrop, true);

    this._keyHandler = (ev: KeyboardEvent) => {
      if (!this.rendered) return;
      if (ev.code !== 'Escape') return;
      const target = ev.target as HTMLElement | null;
      // Only react when focus is inside this window; the inventory window has
      // its own Escape handling and its own trash confirmation.
      if (!target || !el.contains(target)) return;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      ev.preventDefault();
      ev.stopPropagation();
      (ev as any).stopImmediatePropagation?.();
      void this.close();
    };
    document.addEventListener('keydown', this._keyHandler, true);

    try { this.inventoryApp?._dockTrash?.(); } catch (_e) { /* best effort */ }
  }

  async _onClose(options: any) {
    this._detachDocumentListeners();
    this._detachKeyHandler();
    this.inventoryApp?._markTrashWindowClosed?.(this);
    const proto: any = Object.getPrototypeOf(Object.getPrototypeOf(this));
    if (proto?._onClose) await proto._onClose.call(this, options);
  }

  async close(options: any = {}) {
    if (!options?.force) {
      const canClose = await this.confirmCloseIfNeeded();
      if (!canClose) return this;
    }
    this._detachDocumentListeners();
    this._detachKeyHandler();
    const result = await super.close({ ...options, force: true });
    this.inventoryApp?._markTrashWindowClosed?.(this);
    return result;
  }
}
