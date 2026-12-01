import { MODULE_ID, MODULE_TITLE } from './constants';
import { registerSettings } from './settings';
import { registerDnd5eHooks } from './hooks/dnd5e-hooks';
import { registerUiHooks } from './hooks/ui-hooks';
import { registerKeybindings, registerFallbackKeydown } from './input/keybindings';
import { registerApi } from './api';
import { log } from './utils/logger';

// Ensure the grid engine is bundled with the module.
import './engine/grid-engine';

Hooks.once('init', () => {
  log(`Initializing ${MODULE_TITLE}`);
  registerSettings();
  registerUiHooks();
  const load = (foundry as any)?.applications?.handlebars?.loadTemplates
    ?? (globalThis as any).loadTemplates;
  if (typeof load === 'function') {
    void load(['modules/arpg-inventory/templates/inventory.hbs']);
  }
});

Hooks.once('ready', () => {
  log('Ready');
  registerDnd5eHooks();
  const version = (game as any)?.modules?.get?.(MODULE_ID)?.version ?? '0.0.0';
  registerApi(version);
  // Fallback is only needed when Foundry keybindings are unavailable.
  if (!registerKeybindings()) registerFallbackKeydown();
});
