import { MODULE_ID } from '../constants';
import { log, warn } from '../utils/logger';
import { InventoryApp } from '../apps/inventory-app';
import { playInventorySound } from '../utils/sound';
import { canViewInventory } from '../data/permissions';
import { isInventoryBatchActive } from '../utils/inventory-batch';

let appInstance: any = null;
let refreshQueued = false;

export function getInventoryAppInstance() {
  return appInstance;
}

/**
 * Coalesce hook-driven renders. Equipping a few items fires several updateItem
 * hooks in the same tick; rebuilding the full grid once is much cheaper.
 */
function queueRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  queueMicrotask(() => {
    refreshQueued = false;
    if (appInstance?.rendered) void appInstance.render();
  });
}

export function refreshInventoryForActor(actor?: any) {
  if (isInventoryBatchActive()) return;
  if (appInstance?.rendered && (!actor || appInstance.actor === actor)) queueRefresh();
}

/** A remote flag write won the revision race: refresh and tell the user. */
export function notifyRemoteInventoryUpdate(actor?: any) {
  if (!appInstance?.rendered || (actor && appInstance.actor !== actor)) return;
  ui?.notifications?.info?.('Inventory updated by another user');
  queueRefresh();
}

function isTypingTarget(target: any): boolean {
  return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

function resolveActor(actor?: any) {
  if (actor) return actor;
  try {
    const controlled = (canvas as any)?.tokens?.controlled?.[0]?.actor;
    if (controlled) return controlled;
    if ((game as any).user?.character) return (game as any).user.character;
  } catch (e) {}
  return null;
}

export function openInventory(actor?: any) {
  try {
    if (isTypingTarget(document.activeElement)) return;
    const target = resolveActor(actor);
    if (target && !canViewInventory((game as any)?.user, target)) {
      ui?.notifications?.warn?.('You cannot view this inventory');
      return;
    }
    if (appInstance?.rendered && (!target || appInstance.actor === target)) {
      appInstance.bringToFront?.();
      return;
    }
    if (!appInstance || (target && appInstance.actor !== target)) {
      if (appInstance?.rendered) appInstance.close();
      appInstance = new InventoryApp({ actor: target });
    }
    appInstance.render(true);
    playInventorySound('open');
  } catch (e) {
    warn('Failed to open inventory', e);
  }
}

export function closeInventory() {
  if (appInstance?.rendered) {
    appInstance.close();
    playInventorySound('close');
  }
}

export function toggleInventory(actor?: any) {
  const target = resolveActor(actor);
  if (appInstance?.rendered && (!target || appInstance.actor === target)) {
    closeInventory();
    return;
  }
  openInventory(target);
}

export function registerKeybindings() {
  if (!game?.keybindings) return false;
  try {
    game.keybindings.register(MODULE_ID,'openInventory', {
      name:'ARPGINV.Keybindings.OpenInventory.Name',
      hint:'ARPGINV.Keybindings.OpenInventory.Hint',
      editable: [{ key:'KeyB' }],
      onDown: () => {
        toggleInventory();
        return true;
      },
      restricted: false
    });
    log('Keybinding registered (B)');
    return true;
  } catch (e) {
    warn('Keybinding registration failed', e);
    return false;
  }
}

export function registerFallbackKeydown() {
  document.addEventListener('keydown', (ev) => {
    if (ev.code !=='KeyB' || ev.repeat) return;
    if (isTypingTarget(ev.target)) return;
    toggleInventory();
  });
  log('Fallback keydown (B) registered');
}
