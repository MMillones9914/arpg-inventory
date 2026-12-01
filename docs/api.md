# ARPG Inventory API (M9)

Public API for other Foundry VTT modules. Available after the `ready` hook.

## Access

```js
// After ready
const api = game.modules.get('arpg-inventory')?.api;
// or
const api = globalThis.arpgInventory;

// Recommended: wait for hook
Hooks.on('arpgInventory.ready', (api) => {
  // use api
});
```

## Methods

- `openInventory(actor?)`: Opens inventory for actor. If omitted, uses controlled token actor or user character. Brings existing window to front if already open for same actor.
- `closeInventory()`: Closes the active inventory window.
- `toggleInventory(actor?)`: Toggles inventory for resolved actor.
- `getActorInventory(actor)`: Returns normalized inventory data for actor.
- `setActorInventory(actor, inv, options?)`: Persists inventory with revision checking. Returns write result `{ applied, conflict, ... }`.
- `getItemGrid(item)`: Returns normalized item grid `{ w, h, rotatable }`.
- `setItemGrid(item, grid)`: Saves item grid flags.
- `getItemStack(item)`: Returns `{ current, max }`.
- `getItemProperties(item)`: Returns `{ grid, stack, stackable }`.
- `setItemProperties(item, props)`: Saves grid/stackable/stackMax; may split overflow stacks.
- `canEditInventory(user, actor)`: Permission check.
- `canViewInventory(user, actor)`: Permission check.
- `InventoryApp`: ApplicationV2 class for advanced integrations.

## Hooks

- `arpgInventory.ready(api)`: Fired once on Foundry `ready` after API registration.
- `arpgInventory.inventorySaved({ actor, inventory, result, app })`: Fired when `_saveInventory` applies successfully.
- `arpgInventory.inventorySaveConflict({ actor, inventory, result, app })`: Fired when save is rejected due to revision conflict.

## Notes

- Inventory data lives in actor flag `arpg-inventory.inventory`. Prefer API/service methods over mutating flags directly.
- `setActorInventory` enforces revision checks; handle `conflict` results.
- The API is intended for dnd5e actors/items compatible with this module's inventory model.
