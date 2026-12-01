import { MODULE_ID } from './constants';
import { InventoryApp } from './apps/inventory-app';
import { canEditInventory, canViewInventory } from './data/permissions';
import {
  getActorInventory,
  getItemGrid,
  getItemProperties,
  getItemStack,
  setActorInventory,
  setItemGrid,
  setItemProperties
} from './data/inventory-service';
import { closeInventory, openInventory, toggleInventory } from './input/keybindings';

export interface ArpgInventoryApi {
  MODULE_ID: string;
  version: string;
  openInventory: (actor?: any) => void;
  closeInventory: () => void;
  toggleInventory: (actor?: any) => void;
  getActorInventory: (actor: any) => any;
  setActorInventory: (actor: any, inv: any, options?: any) => Promise<any>;
  getItemGrid: (item: any) => any;
  setItemGrid: (item: any, grid: any) => Promise<boolean>;
  getItemStack: (item: any) => any;
  getItemProperties: (item: any) => any;
  setItemProperties: (item: any, props: any) => Promise<boolean>;
  canEditInventory: (user: any, actor: any) => boolean;
  canViewInventory: (user: any, actor: any) => boolean;
  InventoryApp: typeof InventoryApp;
}

export function createApi(version: string): ArpgInventoryApi {
  return {
    MODULE_ID,
    version,
    openInventory,
    closeInventory,
    toggleInventory,
    getActorInventory,
    setActorInventory,
    getItemGrid,
    setItemGrid,
    getItemStack,
    getItemProperties,
    setItemProperties,
    canEditInventory,
    canViewInventory,
    InventoryApp
  };
}

export function registerApi(version: string): ArpgInventoryApi {
  const api = createApi(version);
  const mod = (game as any)?.modules?.get?.(MODULE_ID);
  if (mod) mod.api = api;
  (globalThis as any).arpgInventory = api;
  Hooks.callAll('arpgInventory.ready', api);
  return api;
}
