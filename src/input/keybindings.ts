import { MODULE_ID } from '../constants';
import { log, warn } from '../utils/logger';
import { InventoryApp } from '../apps/inventory-app';
import { playInventorySound } from '../utils/sound';
import { canViewInventory } from '../data/permissions';
import { isInventoryBatchActive } from '../utils/inventory-batch';

let appInstance = null;

export function refreshInventoryForActor(actor?: any) {
  if (isInventoryBatchActive()) return;
  if (appInstance?.rendered && (!actor || appInstance.actor === actor)) appInstance.render();
}

/** A remote flag write won the revision race: refresh and tell the user. */
export function notifyRemoteInventoryUpdate(actor?: any) {
  if (!appInstance?.rendered || (actor && appInstance.actor !== actor)) return;
  ui?.notifications?.info?.('Inventory updated by another user');
  appInstance.render();
}

function isTypingTarget(target: any): boolean {
  return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

export function openInventory() {
  try {
    if (isTypingTarget(document.activeElement)) return;
    let actor = null;
    try {
      const controlled = canvas?.tokens?.controlled?.[0]?.actor;
      if (controlled) actor = controlled;
      else if (game.user?.character) actor = game.user.character;
    } catch (e) {}
    if (actor && !canViewInventory(game?.user, actor)) {
      ui?.notifications?.warn?.('You cannot view this inventory');
      return;
    }
    if (appInstance?.rendered && (!actor || appInstance.actor === actor)) {
      appInstance.close();
      playInventorySound('close');
      return;
    }
    if (!appInstance || (actor && appInstance.actor !== actor)) {
      if (appInstance?.rendered) appInstance.close();
      appInstance = new InventoryApp({ actor });
    }
    appInstance.render(true);
    playInventorySound('open');
  } catch (e) {
    warn('Failed to open inventory', e);
  }
}

export function registerKeybindings() {
  if (!game?.keybindings) return false;
  try {
    game.keybindings.register(MODULE_ID,'openInventory', {
      name:'ARPGINV.Keybindings.OpenInventory.Name',
      hint:'ARPGINV.Keybindings.OpenInventory.Hint',
      editable: [{ key:'KeyB' }],
      onDown: () => {
        openInventory();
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
    openInventory();
  });
  log('Fallback keydown (B) registered');
}
