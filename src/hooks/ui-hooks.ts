import { log, warn } from '../utils/logger';
import { InventoryApp } from '../apps/inventory-app';
import { ItemPropertiesApp } from '../apps/item-properties-app';
import { toggleInventory } from '../input/keybindings';

const PROPERTIES_LABEL = 'ARPG Propiedades';
const CONTROL_ACTION = 'arpgProperties';

function sheetRoot(html: any): HTMLElement | null {
  if (html instanceof HTMLElement) return html;
  const root = html?.[0] ?? html;
  return root?.querySelector ? root : null;
}

function headerIn(root: HTMLElement): HTMLElement | null {
  return root.querySelector('.window-header') ?? root.querySelector('header');
}

function itemFromApp(app: any): any {
  const candidate = app?.item ?? app?.document;
  return candidate?.documentName === 'Item' ? candidate : null;
}

/** Native Foundry 14+ header control entry (rendered inside the 3-dots menu). */
function controlEntry(item: any) {
  return {
    action: CONTROL_ACTION,
    // `icon` must be a FontAwesome class; the SVG is applied via CSS on `classes`.
    icon: 'fa-solid fa-gear',
    label: PROPERTIES_LABEL,
    classes: 'arpg-properties-control',
    group: 'arpg',
    visible: true,
    onClick: () => new ItemPropertiesApp({ item }).render(true)
  };
}

/** Register the entry in Foundry 14+'s native header controls (3-dots menu). */
function addNativeControl(app: any, item: any) {
  if (!app || app instanceof ItemPropertiesApp || app?.id === 'arpg-inventory-properties') return;
  try {
    const actions = app.options?.actions;
    const controls = app.options?.window?.controls;
    if (!actions || typeof actions !== 'object' || !Array.isArray(controls)) return;
    if (!actions[CONTROL_ACTION]) {
      actions[CONTROL_ACTION] = () => new ItemPropertiesApp({ item }).render(true);
    }
    if (!controls.some((entry: any) => entry?.action === CONTROL_ACTION)) {
      controls.push(controlEntry(item));
    }
    if (typeof app._getHeaderControls === 'function' && !app.__arpgControlsPatched) {
      const original = app._getHeaderControls.bind(app);
      app.__arpgControlsPatched = true;
      app._getHeaderControls = (...args: any[]) => {
        const entries = original(...args) ?? [];
        if (!entries.some((entry: any) => entry?.action === CONTROL_ACTION)) entries.push(controlEntry(item));
        return entries;
      };
    }
  } catch (e) {
    warn('Could not register ARPG properties header control', e);
  }
}

export function registerUiHooks() {
  const injectInventory = (app: any, html: any) => {
    // Never inject into the inventory window itself (it also has `actor`).
    if (!app || app instanceof InventoryApp || app?.id === 'arpg-inventory-inventory') return;
    const actor = app?.actor ?? app?.document;
    if (!actor || actor.documentName !== 'Actor') return;
    const root = sheetRoot(html);
    if (!root || root.classList?.contains('arpg-inventory')) return;
    if (root.querySelector('.arpg-open-btn')) return;
    const header = headerIn(root);
    if (!header) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arpg-open-btn';
    btn.textContent = 'Inventory (B)';
    btn.addEventListener('click', () => {
      toggleInventory(actor);
    });
    header.appendChild(btn);
    log('Injected inventory button');
  };

  const injectProperties = (app: any, html: any) => {
    if (!app || app instanceof ItemPropertiesApp || app?.id === 'arpg-inventory-properties') return;
    const item = itemFromApp(app);
    if (!item) return;
    const root = sheetRoot(html);
    if (!root || root.classList?.contains('arpg-inventory')) return;
    addNativeControl(app, item);
  };

  Hooks.on('renderActorSheet', injectInventory);
  Hooks.on('renderActorSheetV2', injectInventory);
  Hooks.on('renderItemSheet', injectProperties);
  Hooks.on('renderItemSheetV2', injectProperties);
  Hooks.on('renderApplicationV2', (app: any, html: any) => {
    injectInventory(app, html);
    injectProperties(app, html);
  });
}
