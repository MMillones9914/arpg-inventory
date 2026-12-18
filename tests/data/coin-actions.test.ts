import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const globals: any = globalThis;
let InventoryAppClass: any;
let actor: any;
let app: any;
let flag: any;
let dialogArgs: any;

class MockDialogV2 {
  static confirm = vi.fn(async () => true);
  constructor(options: any) { dialogArgs = options; }
  render = vi.fn();
}

function makeActor() {
  const items: any = [];
  items.get = () => null;
  const made: any = {
    id: 'actor-1',
    isOwner: true,
    items,
    system: { currency: { pp: 0, gp: 12, ep: 0, sp: 0, cp: 0 } },
    getFlag: (_module: string, key: string) => (key === 'inventory' ? flag : undefined),
    setFlag: vi.fn(async (_module: string, key: string, value: any) => {
      if (key === 'inventory') flag = value;
    }),
    update: vi.fn(async (changes: any) => {
      for (const [key, value] of Object.entries(changes)) {
        if (key === 'system.currency') made.system.currency = value;
        else if (key === 'system') Object.assign(made.system, value ?? {});
      }
      return made;
    })
  };
  return made;
}

beforeAll(async () => {
  globals.foundry = {
    applications: { api: { ApplicationV2: class {}, DialogV2: MockDialogV2 } },
    audio: { AudioHelper: { play: vi.fn() } }
  };
  globals.dnd5e = { applications: { ContextMenu5e: class {} } };
  globals.ui = {
    context: { menuItems: [] },
    notifications: { info: vi.fn(), warn: vi.fn() }
  };
  globals.Hooks = { callAll: vi.fn() };
  globals.game = {
    user: { id: 'u1', isGM: true },
    i18n: { localize: (key: string) => key },
    settings: {
      get: (_module: string, key: string) => ({
        coinConfig: null,
        defaultCapacityMode: 'manual',
        defaultCols: 10,
        defaultRows: 10,
        defaultMaxWeight: 400,
        maxContainers: 3,
        sounds: false
      }[key])
    }
  };
  ({ InventoryApp: InventoryAppClass } = await import('../../src/apps/inventory-app'));
});

beforeEach(() => {
  vi.clearAllMocks();
  MockDialogV2.confirm.mockResolvedValue(true);
  flag = {
    version: 8,
    revision: 1,
    capacity: { mode: 'manual', cols: 10, rows: 10, maxWeight: 400 },
    placements: {
      'arpg-coin:gp:0': {
        x: 0, y: 0, w: 1, h: 2, rotated: false,
        stackKey: 'coin:gp:0', stack: { current: 12, max: 50 }
      }
    },
    containers: [],
    equipment: {},
    weaponSets: {}
  };
  actor = makeActor();
  app = new InventoryAppClass({ actor });
  app.render = vi.fn();
});

describe('virtual coin actions', () => {
  it('offers info, rotate and delete in the right-click menu', () => {
    const target = {
      dataset: { itemId: 'arpg-coin:gp:0' },
      closest: () => ({ dataset: { itemId: 'arpg-coin:gp:0' } })
    };
    app._showCoinInfo = vi.fn();
    app._rotateCoinStack = vi.fn();
    app._deleteCoinStack = vi.fn();

    app._onContextMenuOpen(target);

    const names = globals.ui.context.menuItems.map((entry: any) => entry.name);
    expect(names).toEqual(['arpg-coin-info', 'arpg-coin-rotate', 'arpg-coin-delete']);
    globals.ui.context.menuItems[0].callback();
    globals.ui.context.menuItems[1].callback();
    globals.ui.context.menuItems[2].callback();
    expect(app._showCoinInfo).toHaveBeenCalled();
    expect(app._rotateCoinStack).toHaveBeenCalledWith('arpg-coin:gp:0');
    expect(app._deleteCoinStack).toHaveBeenCalledWith('arpg-coin:gp:0');
  });

  it('rotates the virtual stack and persists the swapped footprint', async () => {
    const ok = await app._rotateCoinStack('arpg-coin:gp:0');
    expect(ok).toBe(true);
    expect(actor.setFlag).toHaveBeenCalled();

    const saved = flag.placements['arpg-coin:gp:0'];
    expect(saved.rotated).toBe(true);
    expect(saved.w).toBe(2);
    expect(saved.h).toBe(1);
    expect(app.render).toHaveBeenCalledWith(true);
  });

  it('deletes a stack by subtracting it from the actor currency', async () => {
    const ok = await app._deleteCoinStack('arpg-coin:gp:0');
    expect(ok).toBe(true);
    expect(MockDialogV2.confirm).toHaveBeenCalled();
    expect(actor.update).toHaveBeenCalledWith({
      'system.currency': { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }
    });
    expect(actor.system.currency.gp).toBe(0);
    expect(app.render).toHaveBeenCalledWith(true);
  });

  it('does not delete currency when the confirmation is declined', async () => {
    MockDialogV2.confirm.mockResolvedValueOnce(false);
    const ok = await app._deleteCoinStack('arpg-coin:gp:0');
    expect(ok).toBe(false);
    expect(actor.update).not.toHaveBeenCalled();
  });

  it('opens a general info dialog with total amount and value', () => {
    app._showCoinInfo();
    expect(dialogArgs.window.title).toBe('ARPGINV.Coins.InfoTitle');
    expect(dialogArgs.content).toContain('ARPGINV.Coins.InfoTotal');
    expect(dialogArgs.content).toContain('<strong>12</strong>');
    expect(dialogArgs.content).toContain('ARPGINV.Coins.InfoGp');
  });

  it('shows the currency amount once in the tooltip and drops the right-click hint', () => {
    const coin = app._coinTokens()[0];
    const lines = app._coinTooltipLines(coin);
    const labels = lines.map((line: any) => line.label);

    expect(labels).toEqual([
      'ARPGINV.Coins.InfoDenomination',
      'ARPGINV.Coins.InfoAmount',
      'ARPGINV.Coins.InfoStacks',
      'ARPGINV.Coins.InfoMaxPerStack',
      'ARPGINV.Coins.InfoSize'
    ]);
    expect(lines.find((line: any) => line.label === 'ARPGINV.Coins.InfoAmount').value).toBe('12');
    expect(labels).not.toContain('ARPGINV.Coins.InfoTotal');
    expect(labels).not.toContain('ARPGINV.Coins.ContextHint');
  });
});
