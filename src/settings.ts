import { MODULE_ID } from './constants';
import { refreshInventoryForActor } from './input/keybindings';
import { CoinConfigApp } from './apps/coin-config-app';
import { DEFAULT_COIN_CONFIG, normalizeCoinConfig } from './data/coins';

export function registerSettings() {
  game.settings.register(MODULE_ID, 'defaultCapacityMode', {
    name:'ARPGINV.Settings.CapacityMode.Name',
    hint:'ARPGINV.Settings.CapacityMode.Hint',
    scope:'world',
    config: true,
    type: String,
    choices: {
      strength:'ARPGINV.Settings.CapacityMode.ChoiceStrength',
      manual:'ARPGINV.Settings.CapacityMode.ChoiceManual'
    },
    default:'manual'
  });

  game.settings.register(MODULE_ID,'defaultCols', {
    name:'ARPGINV.Settings.DefaultCols.Name',
    hint:'ARPGINV.Settings.DefaultCols.Hint',
    scope:'world',
    config: true,
    type: Number,
    default: 10
  });

  game.settings.register(MODULE_ID,'defaultRows', {
    name:'ARPGINV.Settings.DefaultRows.Name',
    hint:'ARPGINV.Settings.DefaultRows.Hint',
    scope:'world',
    config: true,
    type: Number,
    default: 6
  });

  game.settings.register(MODULE_ID,'defaultMaxWeight', {
    name:'ARPGINV.Settings.DefaultMaxWeight.Name',
    hint:'ARPGINV.Settings.DefaultMaxWeight.Hint',
    scope:'world',
    config: true,
    type: Number,
    default: 100
  });

  game.settings.register(MODULE_ID, 'maxContainers', {
    name: 'ARPGINV.Settings.MaxContainers.Name',
    hint: 'ARPGINV.Settings.MaxContainers.Hint',
    scope: 'world',
    config: true,
    type: Number,
    default: 5
  });

  game.settings.register(MODULE_ID, 'coinConfig', {
    name: 'ARPGINV.Settings.CoinConfig.Name',
    hint: 'ARPGINV.Settings.CoinConfig.Hint',
    scope: 'world',
    config: false,
    type: Object,
    default: DEFAULT_COIN_CONFIG,
    onChange: () => refreshInventoryForActor()
  });

  game.settings.registerMenu(MODULE_ID, 'coinConfigMenu', {
    name: 'ARPGINV.Settings.CoinConfigMenu.Name',
    label: 'ARPGINV.Settings.CoinConfigMenu.Label',
    hint: 'ARPGINV.Settings.CoinConfigMenu.Hint',
    icon: 'fas fa-coins',
    type: CoinConfigApp,
    restricted: true
  });

  // M7 — UX, accessibility & theming.
  game.settings.register(MODULE_ID, 'theme', {
    name: 'ARPGINV.Settings.Theme.Name',
    hint: 'ARPGINV.Settings.Theme.Hint',
    scope: 'client',
    config: true,
    type: String,
    choices: {
      light: 'ARPGINV.Settings.Theme.ChoiceLight',
      dark: 'ARPGINV.Settings.Theme.ChoiceDark',
      highContrast: 'ARPGINV.Settings.Theme.ChoiceHighContrast'
    },
    default: 'light',
    onChange: () => refreshInventoryForActor()
  });

  game.settings.register(MODULE_ID, 'sounds', {
    name: 'ARPGINV.Settings.Sounds.Name',
    hint: 'ARPGINV.Settings.Sounds.Hint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: true
  });
}
