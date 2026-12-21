# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.11.14] - 2026-12-21

### Fixed
- El panel de daño elimina la información duplicada: cuando la fórmula base y los modificadores repiten el mismo valor (p. ej. `1 + 3` y `1 + 3`), solo se muestra una vez (`1 + 3`) en vez de `1 + 3 1 + 3`.
- Los términos numéricos repetidos se deduplican al componer la línea de daño, sin quitar bonuses distintos que sí aportan información nueva.

## [0.11.13] - 2026-12-21

### Fixed
- El ataque desarmado ya no muestra el daño normal `1 + mod` junto al dado de artes marciales: cuando dnd5e usa `scale.monk.die`, ese término sobrante se descarta y solo se muestra el dado real con el modificador (`1d6 + 3`).
- Se resuelven los tokens de la fórmula antes de añadir cualquier bonus, evitando que quede un `@mod` literal cuando el Item tiene daño bonus adicional.

## [0.11.12] - 2026-12-21

### Fixed
- El panel de daño ya no deja ningún token `@` sin resolver: `@mod`, `@prof`/`@pb`, `@abilities.<key>.mod`, `@scale.*` y cualquier otra estadística se traducen desde el `getRollData()` real del Item/Activity/actor de dnd5e.
- El ataque desarmado del monje muestra el modificador numérico dentro de la fórmula (p. ej. `1d6 + 3`) en vez de la palabra `mod`, tanto para datos vivos de dnd5e como para datos persistidos con `custom.formula`.
- Los tokens desconocidos se sustituyen por `0` para que nunca aparezca texto `@token` en la interfaz; no se duplica el modificador cuando la fórmula ya lo incluía.

## [0.11.11] - 2026-12-21

### Fixed
- El dado de artes marciales del monje se lee ahora desde el objeto real de dnd5e (`actor.system.scale.monk.die`, con `faces`/`number`), no desde un texto simple. Se elimina el fallback a `1d4` que mostraba un dado incorrecto.
- La fórmula real `1@scale.monk.die + @mod` se convierte en `1d6 + 3` sin dejar un `11d6` ni duplicar el modificador de habilidad.

### Changed
- El inventario no reproduce ningún audio: se eliminan el helper de sonido, el setting de sonidos, sus textos y todas las llamadas al abrir/cerrar, equipar, colocar, apilar o fallar una acción.

## [0.10.38] - 2026-12-10

### Added
- Trash is a real independent ApplicationV2 window again (opens from the trash button) with its own fixed 6x6 grid.
- Items can be dragged into the trash window from the inventory/equipment and dragged back out to the main grid, containers or equipment slots.
- The window includes a "return all" button and a "delete all" button with a DialogV2 confirmation.
- Closing the trash window while it has items now asks for confirmation: accepting deletes those items and closes, cancelling keeps the window open.
- Closing the inventory while the trash window is open applies the same confirmation instead of silently discarding items.

### Fixed
- Cross-window drag & drop no longer depends on the `drop` event landing on the trash window: a dragend fallback based on the final pointer position resolves the destination (trash, grid cell, equipment slot or container tab) and prevents double moves.
- The shared inventory grid builder now powers the trash grid, so placement, stacking, validation, rotation preview and drop-id resolution are identical in both windows.

## [0.11.10] - 2026-12-21

### Fixed
- El panel de daño resuelve la referencia dinámica `scale.monk.die` de dnd5e (ataque desarmado del monje / artes marciales) a su dado real del actor, mostrando p. ej. `1d6 + 3` en vez de `scale.monk.die + 3`.
- Se mantiene el modificador de habilidad del arma (finessa/ranged/STR) y se añade como `+ N`; si el dado escalado ya viene en la fórmula no se duplica.

## [0.11.9] - 2026-12-19

### Changed
- Hacer clic en un arma equipada en la barra de armas ahora dispara el flujo normal de uso/ataque de Foundry/dnd5e (ventana de ataque/actividad, compatible con módulos como Midi-QOL al delegar en `item.use()`/`roll()` genéricos). Arrastrar el arma sigue funcionando: solo cuenta como clic si no hubo movimiento.
- El panel de daño resuelve tokens de dnd5e como `@mod` y `@prof` a valores numéricos reales usando el actor y la habilidad del arma, evitando mostrar literales como `1d8 + @mod`.

### Fixed
- La transición entre sets I/II/III ya no descuadra las manos: al cambiar de set se desequipan también restos de armas/unarmed que hayan quedado `equipped` en dnd5e, y el item real de "Unarmed Strike" queda reservado solo para el set III.
- La sincronización de sets detecta y corrige el caso en que el puño desarmado y un arma normal quedan equipados a la vez, evitando que el cambio de set quite armas equivocadas.

## [0.11.8] - 2026-12-18

### Changed
- El tooltip de las pilas de monedas muestra una sola cantidad: el total real de esa moneda en `system.currency`. Se eliminó la línea duplicada del `amount` de la pila (ya visible en la insignia `xN`) y la pista de "clic derecho", que es evidente al abrir el menú.
- Al rotar una pila, el marco y los badges cambian con la huella `WxH`, pero la imagen permanece upright: se eliminó la rotación visual del `<img>` que deformaba el icono dentro de la celda.

### Fixed
- La imagen, la insignia de cantidad y la marca de rotación quedan dentro del recuadro de la celda: la imagen va en la capa inferior y los indicadores `z-index: 2` por encima, sin desbordarse.

## [0.11.7] - 2026-12-18

### Added
- Las pilas virtuales de monedas ya pueden rotarse desde el menú contextual (o con `R` mientras se arrastran). La rotación se guarda en `placement.rotated` con su huella `WxH` intercambiada, igual que un objeto real, y se conserva al recalcular o validar el grid.
- El menú contextual de cada pila de monedas incluye **información**, **rotar** y **eliminar**. Eliminar una pila resta su cantidad real de `actor.system.currency` (con confirmación) y nunca crea Items falsos.
- Nuevo popup de **información general de monedas**, accesible desde el contador de la derecha de `Cells/Weight` y desde el menú de cualquier pila: muestra total de monedas, valor total en gp y desglose por moneda (cantidad, pilas y máximo por pila). El contador es ahora enfocable por teclado (`Enter`/`Espacio`).
- Tooltip de las pilas de monedas con nombre, cantidad, total de la moneda, número de pilas, tamaño y pista del menú contextual.

### Changed
- Los IDs virtuales de moneda incluyen el índice de la pila en las claves de apilamiento, para que el arrastre no mezcle pilas distintas cuyo respaldo real es `system.currency`.
- La validación de aumentos de moneda (`currencyFits`) respeta la rotación guardada y prueba primero la orientación actual antes de recolocar automáticamente.

### Fixed
- La eliminación de monedas ya no deja colocaciones huérfanas: al cambiar `system.currency`, el render deriva y limpia los tokens activos desde la cantidad real del actor.
- Las imágenes de monedas rotadas mantienen la misma escala que su huella original y muestran una marca `⟳` visible en temas claros y oscuros.

## [0.11.6] - 2026-12-18

### Fixed
- El objeto elegido para el set III ya no se sustituye por otro nombre similar en cada lectura: el ID guardado en el set es la fuente de verdad. Al cambiar a otro set, el ataque desarmado se desequipa pero permanece reservado en el tercer set y nunca cae al grid.

## [0.11.5] - 2026-12-17

### Changed
- Set III no longer invents a virtual unarmed strike. It now takes the actor's **real** Item named "Unarmed Strike"/"Ataque desarmado" (or similar) directly from its inventory, reserves it in the third set, and leaves it out of sets I/II and the grid.
- The set III button shows only an inline SVG fist icon; the "III" text was removed and the icon inherits the UI colour. The item name remains available as the button tooltip/ARIA label.
- Normal weapons equipped through Foundry still drive sets I/II automatically; equipping the real unarmed strike selects set III.

### Performance
- Rendering no longer writes the inventory flag on every refresh: the flag is saved only when auto-placement or coin placement actually changes the layout.
- Hook-driven refreshes are coalesced into one render per tick, and repeated inventory reads/zone-definition rebuilds in drop and keyboard handlers were removed.

## [0.11.4] - 2026-12-17

### Added
- Third weapon set **III** is back, reserved exclusively for the **unarmed strike**: it shows a fist icon on the set button and a virtual unarmed strike in the main-hand slot when active.
- Set III never stores a real Item document or a normal weapon; if a real weapon is equipped, the module switches back to sets I/II automatically.
- Old loadouts stored in a legacy set III are migrated back to the main grid; no weapon is lost.

## [0.11.3] - 2026-12-17

### Added
- Weapon sets now follow dnd5e's real equipped state automatically: when any module changes `system.equipped`, the I/II loadout that matches the equipped weapons becomes active, or the active loadout is updated in place. No direct integration with other modules is required.
- Equipped weapons are removed from the other loadout so an item cannot be reserved in two sets at once; two-handed weapons and shields are handled.

### Fixed
- External equipment changes made by another user/module are persisted to the actor inventory flag by any client that can edit the actor.
- Own item updates are tagged as internal so they are not reprocessed as external equipment changes.
- Missing `getItemGrid` import in the currency-space validation hook (the check silently fell back to "no validation" before).

## [0.11.2] - 2026-12-17

### Fixed
- Coin config menu: fixed oversized icons (constrained preview sizes) and improved dark-mode readability (high-contrast text/inputs).
- Coin stack image in the inventory grid now fills the full cell space (`cover`), while the quantity remains as the normal stack badge (`xN`) on top.

## [0.11.1] - 2026-12-16

### Changed
- Coin config redesigned: expandable per-coin sections (checkbox to enable/configure), dark-readable layout, and vertical scroll.
- Each coin now has a **main icon** (shown in the coin counter on the right side of Cells/Weight) and **3 range icons** (Poco/Medio/Alto) used by the grid stacks.
- Coins now support a configurable **max per stack**; total currency is split into multiple physical stacks in the grid.
- Coin stack quantity is shown as a normal stack badge on the item (`xN`), like other stackables.

### Fixed
- Coin config text/inputs are readable in dark mode.

## [0.11.0] - 2026-12-16

### Added
- New **Coins** settings menu (world): configure each currency (PP/GP/EP/SP/CP) with enabled flag, icon image, and 3 amount ranges (Poco/Medio/Alto) with `max` threshold and inventory size (`WxH` cells).
- Main inventory now shows currency as physical coin stacks: each enabled coin with amount > 0 appears as a grid item using the configured image and the size for its current amount range.
- Coin summary is shown in the inventory info bar (icon + amount) at the opposite side of the cells/capacity label.

### Changed
- Coin stacks are virtual inventory items backed by `actor.system.currency` (dnd5e source of truth). They can be moved inside the main grid; they are not stored as normal Item documents.
- When currency increases, the module validates that the resulting coin stacks fit in the main grid (including range/size changes); if there is no space, the currency increase is blocked with a warning.

## [0.10.40] - 2026-12-16

### Fixed
- Inventory capacity is now exact in usable squares (no full-row rounding): `spaces = ceil(maxWeight / 4)`. Example: STR 14 => 210 lb => 53 squares (last row 3 usable), 180 lb => 45 squares (last row 5 usable, not 50).
- The grid renders/validates only enabled cells for the last partial row; placement, drag preview, auto-place and sort all respect the exact cell limit.
- Container weight-capacity keeps the real declared weight limit while exposing exact usable spaces.

## [0.10.39] - 2026-12-16

### Fixed
- Strength-based capacity now follows the world setting reliably across worlds/actors: the configured `defaultCapacityMode` is treated as authoritative (instead of a stale per-actor saved mode), so switching to Strength applies to existing actor inventories.
- Strength capacity detection is more robust across dnd5e actor data shapes (`encumbrance.max` variants and STR `value/total/score`), preventing the grid from falling back to the default manual 100 lb / 10x3 layout.
- When Strength mode is active, the grid is always derived from the actor's carry capacity (STR/encumbrance) so different STR values produce different grid sizes.

### Removed
- Removed the experimental trash window/zone UI for now (per user request) while the core inventory placement/capacity behavior is stabilized.

## [0.10.37] - 2026-12-09

### Fixed
- Fixed critical bug where items moved to the trash panel could get stuck there (and/or appear missing from main inventory) due to trash zone being treated as sticky over real zones. Real inventory zones now win on stale duplicates; trash only keeps items that are exclusively in trash.
- Added one-time repair on inventory render to restore items left only in trash by v0.10.35/0.10.36 back to the main inventory (auto-placed).
- Trash panel remains an integrated 6x6 grid using the same drag/drop placement logic as the main inventory, with drop ID fallbacks for dragend timing.

## [0.10.36] - 2026-12-09

### Fixed
- Trash grid drop now also resolves dragged item IDs from JSON/UUID dataTransfer payloads (in addition to drag state fallback), making drops work when dragend timing clears state.

## [0.10.35] - 2026-12-09

### Fixed
- Rebuilt trash as a plain 6x6 inventory grid panel (same grid builder/placement logic as main inventory), removing the old trash-window approach entirely.
- Fixed drop reliability: dragend/drop timing fallback (`dragItemId`/`_lastDragItemId`/dataTransfer id) and trash treated as a built-in fixed zone (not container tab).
- Fixed service sync so items placed in trash stay in trash (no auto-move back to main/container).

## [0.10.34] - 2026-12-09

### Fixed
- Integrated trash panel (6x6) now uses the same grid placement path as the main inventory and accepts drops reliably (drag id fallback on drop/end-drag timing).
- Trash is treated as a built-in fixed zone (not a container tab) so items can be moved in/out like any other inventory grid.

## [0.10.33] - 2026-12-09

### Changed
- Removed the separate trash window/app and its custom drop logic. Trash is now a built-in 6x6 inventory zone shown as an extension panel inside the inventory (same grid/drag/drop logic as normal inventory).
- Trash button toggles the trash panel; items can be moved in/out using the normal inventory drag-and-drop.

## [0.10.32] - 2026-12-09

### Fixed
- Removed dnd5e legacy `actor.system.bonuses.*.damage` reads (use v14/dnd5e rolls damage bonus path only) to avoid deprecation warnings when opening the inventory.
- Trash drop now also listens at document-capture level and only acts when the pointer is over the trash window, so drops are not swallowed silently by other layers.

## [0.10.31] - 2026-12-09

### Fixed
- Trash drop listeners are now attached on every render to the actual trash DOM nodes (root/grid/window-content) and also capture on the app element, preventing drops from being swallowed silently.
- When a drop cannot resolve an item id, the trash window now logs details and shows a warning instead of failing silently.

## [0.10.30] - 2026-12-09

### Fixed
- Rebuilt trash drop wiring again: drop handlers are bound both on rendered trash nodes and on the trash window element (capture), with clear warn/notification when an ID cannot be resolved.
- Drag payload now includes plain id + JSON (`id/uuid/type`) and shared drag-id fallback, improving cross-window drops into trash.

## [0.10.29] - 2026-12-09

### Fixed
- Rewrote trash again with a v14-safe, self-contained flow (no deprecated global `TextEditor`/`Dialog` usage). Drag/drop uses shared drag id + dataTransfer parsing; move/return/purge are handled inside the trash module with save-conflict retry.

## [0.10.28] - 2026-12-09

### Fixed
- Rewrote trash module from scratch with a self-contained move/return/purge flow (no dependency on inventory drag state). Drops resolve item ids from drag state, dataTransfer plain/json, and Foundry drag payloads.
- Trash now stages items reliably (including equipped items), confirms before deleting on close/purge, and supports double-click return to main inventory.

## [0.10.27] - 2026-12-09

### Fixed
- Rebuilt trash window drop handling: resolves dragged items from drag state/last id/dataTransfer UUID, accepts drops on root/grid, and moves items via dedicated trash path so items can be staged reliably.
- Trash close/delete confirmations use DialogV2 (with fallback), delete-all purges staged items, and closing trash with items asks before deleting.

## [0.10.26] - 2026-12-09

### Fixed
- Trash drop is now handled by a dedicated, deterministic move-to-trash path (no fragile drag-state dependency), so items can actually be staged in the trash reliably.
- Trash drop resolves ids from drag state, last drag id fallback, or dataTransfer UUID/id; it also clears equipped state when staging and restores original placement on failure.

## [0.10.25] - 2026-12-08

### Fixed
- Dropping items into the trash now resolves the dragged item reliably (drag state or dataTransfer UUID/id), clamps to a valid trash cell, and falls back to first free trash slot when needed.
- Trash staging also wins over stale weapon-set references during normalization (equipped weapons in active/inactive sets no longer bounce out of trash).
- Moving items to trash/main is batched and restores the original placement on failure.

## [0.10.24] - 2026-12-03

### Fixed
- Trash staging now wins over a stale `system.equipped` flag during inventory normalization, so items stay in the trash instead of bouncing back to equipment slots.
- Drop into trash resolves the dragged id from internal state or `dataTransfer`; returning from trash runs in a write batch and restores the trash placement if the main inventory has no space.

## [0.10.23] - 2026-12-03

### Fixed
- Fixed trash-to-inventory moves: trash is sticky only when no real grid placement exists; real-zone placements win and cross-zone moves become unplaced in the target zone so auto-place can reassign a valid cell.

## [0.10.22] - 2026-12-03

### Fixed
- Returning items from the trash to the main inventory now works reliably (including when dragging back) and restores placement safely if there is no space.

## [0.10.21] - 2026-12-03

### Fixed
- Trash window now docks to the actual inventory window rectangle (not the Foundry viewport) and follows it when moved; header dragging is blocked.
- Trashed items can be returned to the inventory again: dragging back works with a resolvable payload, and double-click returns the item to the first free main cell.

## [0.10.20] - 2026-12-02

### Added
- Trash staging window (6x6): docked side window opened by a trash button, non-movable, for temporarily holding items while reorganizing inventory.
- Trash purge action deletes all items currently in trash after confirmation; closing inventory/trash with trashed items warns and can delete them on accept.

### Changed
- Inventory schema bumped to v6 with persisted `trash` zone.

## [0.10.19] - 2026-12-02

### Fixed
- ARPG Propiedades: improved text, input, hint, button, and error contrast in dark/high-contrast themes so dimension editing is readable.

## [0.10.18] - 2026-12-02

### Changed
- Inventory window is no longer resizable.
- Light theme background overlay reduced so white-background details are more visible.

## [0.10.17] - 2026-12-02

### Changed
- Theme backgrounds now scale to the inventory window height (`background-size: auto 100%`) and stay centered, avoiding stretched artwork while keeping visible detail.

## [0.10.16] - 2026-12-02

### Fixed
- Theme CSS selectors now also target `.arpginv-root` / `.arpginv-theme--*` so light/dark/high-contrast and background images apply reliably in the rendered inventory root.

## [0.10.15] - 2026-12-02

### Fixed
- Included `background/` in release packaging so theme backgrounds (`white-background.jpg` / `dark-background.webp`) are actually shipped in the installed module zip.

## [0.10.14] - 2026-12-02

### Changed
- Inventory filters/search controls now use explicit theme-aware colors for better readability in light, dark, and high-contrast modes.
- Inventory background now uses theme art from `background/`: `white-background.jpg` in light mode and `dark-background.webp` in dark mode (high contrast keeps a solid background for accessibility).
- Shortcuts/help panel updated: removed unreliable `R` rotation shortcut and documents right-click rotation, sort, and Shift+Sort all zones.

## [0.10.13] - 2026-12-02

### Added
- Inventory organizer button: re-packs the active zone with a deterministic low-memory best-fit pass. Items are grouped by functional category, then size, rarity and name; the packer rotates an item only when that orientation is needed or places it earlier.
- Shift+click on **Sort** packs every available zone (main inventory + containers) using the same pass.
- Sorting is atomic: if every item cannot fit in the targeted zone(s), the inventory is left untouched and a warning is shown. Foundry container membership and equipped items are never changed by sorting.

## [0.10.12] - 2026-12-02

### Fixed
- Rotated item artwork now keeps the exact same scale/proportions as its unrotated view: the image is sized to the item's base footprint first, then rotated 90°, so the swapped frame matches the rotated visual box without stretching or extra scaling.

## [0.10.11] - 2026-12-02

### Changed
- Rotated grid items now rotate their artwork 90 degrees along with the swapped frame, with an aspect-aware scale so the image still covers the new rectangular cell.

## [0.10.10] - 2026-12-02

### Changed
- Rotating an item now automatically searches the current inventory zone for the first free position when the rotated footprint does not fit in its current cell. If no space exists anywhere in that zone, it shows the existing warning instead.

## [0.10.9] - 2026-12-02

### Fixed
- Rotated placement is now preserved when moving an already rotated item: drag/place uses base grid + rotated flag consistently so a 2x3 rotated to 3x2 stays 3x2 after moving.

## [0.10.8] - 2026-12-02

### Fixed
- Item rotation while dragging: pressing `R` now reliably rotates rotatable items during a native drag. The drag key listener is attached on dragstart with capture, mouse position is tracked from dragstart, and the active grid preview is refreshed immediately on rotation.
- Added a right-click context menu option **Rotar** for grid items (main/container) so users can rotate without relying on drag keybind focus.
- Rotated items now keep their rotated dimensions when dragged/moved again; drag preview/place uses the rotated state consistently.

## [0.10.6] - 2026-12-01

### Added
- Support dropping external Foundry Item data directly onto the ARPG inventory grid. If the item already exists on the actor, it is placed; if it comes from outside (compendium/directory/another actor), a copy is created on the actor and placed in the dropped cell.

## [0.10.5] - 2026-12-01

### Fixed
- Versatile hand toggle now shows clear state: inactive/1-hand in grey, active/2-hands in full color.
- When switching a versatile weapon to two hands while a shield/offhand is equipped, the displaced offhand is returned to the main bag (or marked for auto-place) immediately and its Foundry equipped/container state is synced, so it no longer disappears until weapon set swap.

## [0.10.4] - 2026-12-01

### Fixed
- Removed static placeholder grid from Handlebars template/fallback. JS builds the active zone grid dynamically and now only that grid is inserted, fixing the duplicated blank grid space above weapon sets.

## [0.10.3] - 2026-12-01

### Fixed
- Fixed large blank space above weapon sets by rebuilding the inventory pane content with `replaceChildren(...)` instead of appending template shell nodes again, preventing duplicated layout blocks.

## [0.10.2] - 2026-12-01

### Fixed
- Fixed blank duplicate window artifact when opening inventory by removing the conflicting `arpg-inventory` class from the rendered root template (AppV2 window already has that class).
- Inventory header button now toggles the shared inventory app instead of creating a new instance.

## [0.10.1] - 2026-12-01

### Fixed
- Restored full `styles/arpg-inventory.css` / `src/styles/arpg-inventory.scss` after 0.9 build accidentally truncated them to a compile error, which broke Foundry UI layout and ARPG inventory rendering.

## [0.10.0] - 2026-12-01

### Added
- M9 Public API & extensibility: `game.modules.get('arpg-inventory').api` and `globalThis.arpgInventory`, with open/close/toggle, inventory/item read-write helpers, permission helpers, and `InventoryApp` export.
- Own hooks: `arpgInventory.ready`, `arpgInventory.inventorySaved`, `arpgInventory.inventorySaveConflict`.
- Public API documentation in `docs/api.md`.

### Changed
- Keybinding/open behavior supports toggle; `openInventory(actor?)` can target a specific actor.

## [0.9.0] - 2026-12-01

### Changed
- Major internal refactor for responsiveness: inventory actions now batch embedded Item document updates into a single `updateEmbeddedDocuments` call where possible, reducing sequential Foundry writes during equip/move/stack/weapon-set changes.
- Item property saves now use a single `item.update(...)` for grid/stack flags.
- Added a Handlebars shell template (`templates/inventory.hbs`) preloaded on init; rendering still binds interactive behavior in TypeScript for compatibility while preparing the UI for future partial-render work.
- Added SCSS source (`src/styles/arpg-inventory.scss`) compiled to `styles/arpg-inventory.css` as part of build for maintainability.

### Notes
- Handlebars/SCSS are maintainability/refactor groundwork; the main perceived performance gain comes from batched document updates, not from template/CSS technology alone.

## [0.8.26] - 2026-12-01

### Changed
- Weapon sets reduced back to 2 (`I`, `II`) while keeping full-width set buttons above the weapon description.
- Migrating from v4 returns weapons stored only in removed set `III` to the main inventory as unplaced items so auto-place can reposition them.
- Inventory schema moved to v5.

## [0.8.25] - 2026-12-01

### Changed
- Weapon sets expanded from 2 to 3 (`I`, `II`, `III`); the set buttons now stretch to fill the full width above the weapon description.
- Weapon set storage changed: placing a weapon into a hand stores it in the active set. Switching sets no longer returns the previous set's weapons to the main inventory; they stay saved in their set (unequipped) until that set is selected again or the item is moved elsewhere.
- Items saved in inactive weapon sets are treated as reserved homes (not in grid, not equipped). Inventory schema moved to v4.

## [0.8.24] - 2026-11-30

### Added
- Two weapon sets, `I` and `II`, shown as buttons above the weapon description. Selecting a set equips its saved mainhand/offhand weapons and returns the previous set's weapons to the main inventory, without touching armour, accessories or ammo.
- The swap is saved in one inventory batch, then syncs dnd5e's `system.equipped` and `system.container`. If there is no free bag cell for a returned weapon, the change is cancelled without saving.
- Two-handed weapons are stored once per set (`mainhand`, `offhand: null`). The inventory schema moves to v3 and seeds set I from the currently equipped hands when upgrading.

## [0.8.23] - 2026-11-30

### Fixed
- Right-click no longer throws `setting getter-only property "actor"`: dnd5e's inventory element defines `actor` and `app` as read-only getters, so the helper now shadows them with own data properties via `Object.defineProperty`.
- Errors while building context options can no longer abort Foundry's menu render and leave `ui.context` pointing at an unrendered menu (the follow-up `this[#element] is undefined` error). A failure now falls back to the basic menu and is logged.
- The dnd5e `getItemContextOptions` hook is now called with `ui.context.menuItems` already assigned, matching dnd5e's order.

## [0.8.22] - 2026-11-30

### Fixed
- Right-click no longer throws `can't access property "remove", this[#element] is undefined`. The context menu is now created once per inventory window and bound to `document.body` with a selector scoped to that window, instead of being recreated on every render against a detached root. Its `onClose` also removes the stale `context` class from the item.

## [0.8.21] - 2026-11-30

### Fixed
- Right-click now uses dnd5e's real Item context options (View, Edit, Duplicate, Delete, Equip, Favorite, attunement, charges, etc.) instead of a short custom list. The `e.dataset is undefined` error came from using the wrong callback argument: Foundry passes `(event, target)` and dnd5e fills the menu through `ui.context.menuItems` in its `onOpen` callback.
- Shift/Ctrl stack splitting no longer renders the new stack in a free cell and then moves it: document writes are grouped in a batch that suppresses intermediate syncs/refreshes, and the stack is written straight into the drop cell with one final render.
- Stack quantities and flags are updated in a single document update instead of two.

## [0.8.20] - 2026-11-30

### Added
- Right-clicking an item in the inventory (grid or equipment slot) opens a Foundry-style context menu: Open Item Sheet, Duplicate, Delete and Copy Link.
- Shift-dragging a stack splits off half of it (rounded up) into a new stack placed at the drop cell; the original keeps the rest.
- Ctrl/Cmd-dragging a stack splits off exactly one item into a new stack at the drop cell.

## [0.8.19] - 2026-11-30

### Fixed
- Placement stack counts are now refreshed from the Item's real quantity whenever the inventory is read, so reducing a stack from 10 to 8 no longer leaves a stale `x1` behind. Merging `8 + 1` now produces a single `9` instead of `2`.

## [0.8.18] - 2026-11-30

### Changed
- Dropping a stack onto another stack of the same item now merges as much as the limit allows: `4 + 4` with limit `8` becomes a single `8`, and `5 + 5` with limit `8` becomes `8` plus a second stack of `2` beside it.
- The dragged Item document is consumed only on a full merge; on a partial merge both documents survive with their updated quantities and the remainder is placed in the first free cell.

## [0.8.17] - 2026-11-30

### Fixed
- A stack limit is now authoritative: setting a limit of 5 with quantity 6 creates a full stack of 5 plus a second stack of 1 beside it, instead of silently raising the limit to 6. Limits are never widened to absorb quantity.
- Overflow is split when the quantity changes on the item sheet or when the limit is lowered in `ARPG Propiedades`; repeated overflow is split into as many stacks as needed.
- Dark theme info-panel and properties text is now white instead of grey.

## [0.8.16] - 2026-11-30

### Fixed
- `ARPG Propiedades` is now registered exclusively as a native Foundry 14+ header control entry inside the 3-dots options menu of item sheets; the loose header button that overlapped the item sheet was removed.
- The `icons/svg/stone-path.svg` icon is rendered at menu-icon size (14x14) via CSS on the native control entry, so it no longer covers the item interface.

## [0.8.15] - 2026-11-26

### Added
- The item-sheet button is now `ARPG Propiedades` (with the `icons/svg/stone-path.svg` icon) and opens a window with three fields: dimensions (`WxH`), an `Estaqueable` checkbox, and a `Límite` field enabled only when the checkbox is on.
- The same entry is also added to Foundry 14's header 3-dots controls menu of item sheets.
- Stackable items always show their quantity badge, including `x1`, both on the grid and in equipment slots.

### Changed
- Stacking state comes from an explicit item flag (falling back to the dnd5e type default); unstackable items report a stack size of 1.
- Saving properties writes dimensions, stackable state and stack limit together and refreshes the inventory.

## [0.8.14] - 2026-11-26

### Added
- Foundry item sheets now show a `Dimensiones` button in their header, next to where actor sheets get `Inventory (B)`.
- Clicking it opens a small window where the item's grid size can be typed as `WxH` (for example `2x4`), saved on the Item and applied to every inventory zone.
- Item dimension editing is permission-aware and accepts `x`, `×` or `,` as the separator; values are limited to 1–10 per side.

### Changed
- Grid flags and typed dimensions are normalized through a single helper, so oversized saved grids no longer break placement.

## [0.8.13] - 2026-11-26

### Added
- Double-clicking any item (grid or equipment slot) now opens that item's real Foundry sheet.

### Changed
- Item hover tooltips now show only name, rarity (with its matching colour), item type, equipped state when applicable, and quantity. Damage, uses, weight, properties and other details were removed from the tooltip.

## [0.8.12] - 2026-11-26

### Added
- Damage rows now append the actor's ability modifier and configured damage bonus for melee/ranged weapon attacks.

### Changed
- Removed the `Ataque` row from the info panel.
- List bullets and dotted underlines were removed; values use a lighter theme-aware colour.
- Finesse weapons use the actor's higher STR/DEX modifier; ranged weapons use DEX.

## [0.8.11] - 2026-11-26

### Changed
- Removed the AC row from the equipment info panel and dropped AC from `EquippedInfo`.
- Melee reach stays in the `Alcance` row; ranged range is unchanged.
- Removed the extra 1-hand/2-hands damage row; the main `Daño` row already shows the active die.
- Every field is now a vertical block: bold title on top, value underneath. Single properties also render inside their list block instead of beside the label.

## [0.8.10] - 2026-11-26

### Changed
- Reordered equipment info into identity, attack, damage, defence, traits and requirements.
- Damage and AC values now use the active theme's text colour, so the dice are readable in the light theme.
- Weapon mastery uses theme-aware highlight colours instead of fixed pale yellow, with matching border/background in light, dark and high-contrast themes.
- Info panel scrollbar is now visible and uses theme colours; muted labels have explicit readable colours.

## [0.8.9] - 2026-11-26

### Added
- Thrown weapons now show their two distances on the `thr` property (for example `Arrojadiza 20/60 ft`) while `Alcance` keeps the normal melee reach.
- Ranges use the weapon's dnd5e units and localized abbreviations.

### Changed
- Properties now render as a block: the `Propiedades` label sits above the list, with one property per line.
- Removed the `Manos` row from the info panel.
- Attack bonus is now read from dnd5e 6.x attack activities instead of the legacy `system.attack`.

## [0.8.8] - 2026-11-26

### Added
- Hover descriptions for every equipment property, mastery, damage type and damage row. Properties and damage types render as a labelled list when there is more than one entry.

### Changed
- Removed the uses row from the equipment info panel.
- Switching a versatile weapon to two hands now shows the versatile damage die in the panel. Foundry's own per-activity attack mode is kept in sync, so attack and damage rolls use that die automatically.
- The 1/2-hands toggle image is square and fills the whole button.

## [0.8.7] - 2026-11-26

### Changed
- The offhand copy of a two-handed weapon now shows the same equipped weapon art in muted lead-grey, making it clear both hands hold one weapon.
- The hands toggle moved off the info panel onto the equipped weapon image (bottom-right) and uses `icons/skills/melee/hand-grip-staff-blue.webp`.
- Equipment info panel now shows every available field with labelled rows: rarity, mastery, base/versatile damage with damage type, attack, AC, range, attunement, uses, hands and all dnd5e properties. It scrolls instead of hiding data. Weapon slots were slightly narrowed to give the panel more room.

## [0.8.6] - 2026-11-26

### Added
- Single weapon-info panel between mainhand and offhand. Clicking mainhand, offhand or ammo switches the details shown there.
- Panel shows weapon damage (including versatile damage), the weapon mastery (highlighted when the actor has mastered that base weapon), dnd5e properties, AC for shields/armor, and properties for relics or other equipment.
- Versatile weapons get a 1-hand/2-hands toggle. Two-handed weapons (`two`) occupy both hand slots; a versatile weapon occupies both only when switched to two hands.

## [0.8.5] - 2026-11-26

### Added
- Dropping an item into an equipment slot now sets dnd5e's real `system.equipped` flag and clears `system.container`, so Foundry shows it as equipped and it disappears from every inventory grid.
- Equipping an item in Foundry is detected by the `updateItem` hook and mirrored into the matching equipment slot (weapon → mainhand/offhand, shield → offhand, armor → body, rings, neck, boots, etc.). A slot chosen in our UI is preserved.
- Dragging an equipped item back to a grid or container clears `system.equipped`. Unequipping in Foundry returns the item to the inventory.

## [0.8.4] - 2026-11-26

### Fixed
- Moving an item into a container now writes dnd5e's real `system.container` field on the Item document, so Foundry itself moves the object instead of leaving a second copy outside the bag.
- Container membership is now the source of truth when loading the flag: an item appears only in the zone that owns it in Foundry, never in both the main grid and a container. Auto-placement is restricted to that same zone.
- Moving back to the main grid, equipping or unequipping clears `system.container`; native Foundry container moves are picked up by the `updateItem` hook.

## [0.8.3] - 2026-11-26

### Changed
- Removed the "Inventario" pane heading; its row is no longer wasted vertical space.
- The window content is a flex column and the root scrolls vertically, so tall grids (e.g. 10×8 at 300 lb) are reachable instead of being clipped at the bottom.

## [0.8.2] - 2026-11-26

### Fixed
- The main grid always uses **10 columns**; only rows grow with capacity (300 lb / 4 = 75 spaces → 10×8). Container zones are capped to the same width.
- The inventory pane now has a fixed width derived from those 10 columns, so its contents no longer overflow or get clipped by the window. Added `max-width`/`overflow` guards in CSS.

## [0.8.1] - 2026-11-26

### Fixed
- The main inventory grid is now derived from carry weight at 4 lb per space in every capacity mode: a 300 lb actor gets 75 cells (15×5), not the old fixed 10×6 grid. `defaultCols`/`defaultRows` remain only as a fallback when no weight is declared.
- Strength updates re-derive the grid, and placements outside a resized grid are clamped and reflowed to valid cells instead of overlapping.
- Default container placeholders always initialize an empty `placements` map.

## [0.8.0] - 2026-11-26

### Added
- `src/data/permissions.ts`: the GM edits every actor, a player edits only actors they own, and observers get a read-only view. `src/data/inventory-sync.ts`: pure revision helpers (`revisionOf`, `isStaleWrite`, `applyRevision`, `newerInventory`). 8 new tests (total 64).

### Changed
- Every inventory write bumps `revision` and records `updatedBy`/`updatedAt`. Stale writes are rejected with a warning and the panel reloads the winning copy.
- Remote flag updates refresh open panels and notify the user; actor/item hooks only normalize inventories from the client that made the change.

## [0.7.7] - 2026-11-26

### Added
- `src/data/inventory-items.ts`: pure allowlist/denylist for carryable dnd5e items. Non-physical types (`background`, `class`, `facility`, `feat`/`feature`, `race`/`species`, `renown`, `spell`, `subclass`) are excluded; unknown module types stay allowed. 3 new tests (total 56).

### Changed
- Only inventory-eligible items are rendered, auto-placed, equipped, filtered or counted toward carried weight. Stale placements of excluded items are removed on the next actor sync.

## [0.7.6] - 2026-11-26

### Added
- Container tabs can be reordered by dragging one tab onto another; the chosen order persists in `inventory.containerOrder` and survives container syncs.
- Drop-target outline and drag feedback for tabs; help panel lists both tab reordering and bag swapping.

## [0.7.5] - 2026-11-26

### Added
- `swapItems()` in `src/engine/grid-engine.ts`: dragging a bag onto another bag in the same zone exchanges their positions (clamped when their sizes differ). 4 new tests (total 52).
- `_bagSwap()` in the inventory app: swap preview and drop handling, restricted to items detected as containers.

### Changed
- Count-capacity containers no longer create one cell per item. A quiver is now a single **1×2 slot** (arrow-sized) with a declared stack limit of 20; count containers for other contents use a 1×1 slot. Weight-capacity containers keep the 4 lb per cell rule.
- Ammo items default to a **1×2** grid size, matching the quiver slot.
- Zone info shows `Loaded n/max` for count containers instead of a meaningless weight limit; stacks larger than the declared count are rejected.

## [0.7.4] - 2026-11-26

### Added
- Zona de inventario **por cada contenedor que lleva el actor**: se crea una pestaña extra por ítem (tipo `container` o quiver por nombre), con el icono del ítem y su capacidad propia. 9 tests nuevos (total 48).
- Setting mundial `maxContainers` (mínimo 1, por defecto 5): el GM limita cuántas zonas de contenedor pueden mostrarse.
- `src/data/container-capacity.ts`: 4 lb = 1 celda; `capacity.weight` / legacy `capacity.type: "weight"` por peso y `capacity.count` por conteo; rejilla cuadrada exacta (40 lb -> 5×2, 20 flechas -> 5×4, 4 lb -> 1×1).

### Changed
- Las definiciones `backpack`/`quiver` sin ítem propio quedan como placeholders inactivos; si existe un ítem dedicado, su pestaña dinámica sustituye al placeholder.
- Los ítems guardados en un contenedor que desaparece (o queda fuera del límite del GM) se liberan y se recolocan en una zona válida.

## [0.7.3] - 2026-11-26

### Added
- `findContainerItem()` en `src/data/containers.ts`: el icono de la pestaña del contenedor usa la imagen del ítem que el actor lleva (misma imagen que el container). 2 tests nuevos (total 39).
- Claves `ARPGINV.App.NoContainer` y `ARPGINV.App.NeedContainer` en `lang/en.json` para la alerta de zona sin contenedor.

### Changed
- Cualquier ítem de tipo `container` habilita la zona `backpack`, sin depender del nombre; los ítems con nombre `quiver`/`carcaj` siguen habilitando solo `quiver`.
- Las pestañas de contenedores inexistentes ya no se ocultan: se muestran con su placeholder grisáreo, borde discontinuo y `aria-disabled`, para que se vea que esa zona existe.
- Al pulsar, usar el atajo o soltar un ítem en una pestaña sin contenedor, se muestra una alerta (`ui.notifications.warn`) indicando que se necesita un contenedor; la zona sigue sin ser destino válido.
- La pestaña de contenedor disponible muestra la imagen del ítem contenedor; la inexistente muestra el icono core de Foundry atenuado.

## [0.7.2] - 2026-11-26

### Added
- Reglas puras de disponibilidad de contenedores en `src/data/containers.ts` + 3 tests nuevos (total 37): el actor debe poseer un ítem `backpack`/`mochila` o `quiver`/`carcaj` para usar cada zona.

### Changed
- Las pestañas `Backpack` y `Quiver` solo se muestran cuando el actor tiene ese contenedor; si desaparece, la pestaña se oculta y la zona deja de ser destino válido para drag & drop, atajos y teclado.
- El icono de la zona `main` se muestra a color (siempre disponible), al igual que el de los contenedores disponibles.
- El placeholder de las armas (`mainhand`, `offhand`, `ammo`) cubre todo el slot (`object-fit: cover`, sin padding), igual que la imagen del ítem equipado.

### Fixed
- Los ítems guardados en un contenedor que el actor ya no posee se liberan y vuelven a colocarse en una zona disponible en lugar de quedar ocultos.

## [0.7.1] - 2026-11-26

### Added
- Placeholders de **imágenes core de Foundry** para slots vacíos: 11 slots del panel de equipo, 3 espacios de armas y 3 pestañas de zona. Se muestran únicamente cuando no hay nada equipado/asignado.
- Mapa puro `src/data/placeholders.ts` con las rutas de los icons y 4 tests nuevos (total 34).

### Changed
- Eliminado el slot `legs` (pantalones) y añadidos `wrist` (brazaletes) y `waist` (cinturón) en la columna derecha; el panel de equipo pasa a 11 slots + 3 de armas (14 en total).
- Los códigos de texto (`CAB`, `CUE`, …) ya no se renderizan; el nombre del slot sigue disponible en tooltip/aria-label.
- Las pestañas de zona muestran icono en lugar de texto; el nombre se conserva en tooltip y aria-label.
- Todos los placeholders comparten el mismo estilo grisáreo (`grayscale(1)`, opacidad 0.4) para que queden como fondo.

### Fixed
- Al quitar `legs`, la normalización ya no conserva ese slot en flags guardados; el item queda libre y se autocoloca en el grid.

## [0.7.0] - 2026-11-25

### Added — M7 UX, accessibility & theming
- Barra de búsqueda por nombre (insensible a acentos) y panel desplegable de filtros por tipo, rareza y zona, con contador `mostrados/total`. Los objetos que no coinciden se atenúan y los que coinciden se resaltan.
- Tooltip propio en objetos y slots del equipo: nombre, tipo, rareza, peso, cantidad, usos, attunement y datos de arma (daño, ataque, alcance, propiedades). Funciona con ratón y con foco de teclado; sustituye al `title` nativo.
- Atajos: **B** abre/cierra el inventario, **R** rota al arrastrar, **Esc** cierra, **1/2/3** cambian de zona, **Tab** recorre slots y objetos, **Enter** mueve el objeto enfocado o desequipa el slot enfocado. Panel de ayuda con `?`.
- Temas **claro**, **oscuro** y **alto contraste** (setting por cliente) con variables CSS centralizadas; el cambio se aplica en caliente a la ventana abierta.
- Sonidos configurables (setting por cliente) para abrir, cerrar, equipar, colocar, apilar y colocación inválida, usando únicamente assets de Foundry.
- Accesibilidad: `aria-label`, `role="button"`, `tabindex` y outline de foco visible en objetos, slots y controles.

### Changed
- Módulo puro `src/data/ux.ts` con filtros, opciones de selector, peso y tooltips; 6 tests nuevos (total 30).
- `itemWeight` se movió a `src/data/ux.ts` y la UI reutiliza esa helper.
- B pasa de "abrir" a "abrir/cerrar" y no actúa mientras se escribe en un campo.

### Fixed
- El tooltip no se recorta dentro de la ventana: se renderiza en `document.body` con posición fija y se limpia al cerrar.
- Los handlers de teclado y tooltip se eliminan al cerrar la app.

## [0.6.0] - 2026-11-25

### Added — M6 D&D 5e integration
- Contenido de los espacios reservados junto a las armas: daño, bonificación de ataque, alcance, usos y estado de attunement del arma equipada (el tooltip incluye nombre, rareza y propiedades).
- Módulo puro `src/data/dnd5e.ts` con tests: capacidad por Fuerza, mapeo de tipos dnd5e, attunement, usos y permisos de edición.
- Hook `updateItem` para resincronizar al cambiar cantidad, attunement, usos, tipo, rareza o daño, refrescando la ventana abierta.
- Indicador compacto de attunement (`A`/`R`) en slots y objetos del grid; tooltips con usos.

### Changed
- Tamaños por defecto por tipo dnd5e: armadura 2×3, escudo 2×2, herramienta 1×2, contenedores 2×2, foco 1×1 y munición con stack máximo 20.
- La capacidad por Fuerza usa `system.attributes.encumbrance.max` de dnd5e con fallback `Fuerza × 15`.

### Fixed
- Edición restringida a GM: auto-colocación, drag & drop, equipar y apilado no se ejecutan para otros usuarios, que ven el inventario en solo lectura.

## [0.5.13] - 2026-11-25

### Changed
- Margen superior e izquierdo aumentado 5px más: de 2px a **7px** para centrar mejor el contenido.

## [0.5.12] - 2026-11-25

### Changed
- Margen superior e izquierdo aumentado a **2px** (antes 0) para que el contenido no quede apegado; abajo y derecha se mantienen en 5px.

## [0.5.11] - 2026-11-25

### Changed
- El contenido se ancla arriba a la izquierda: padding interno de `.window-content` forzado a 0 y padding de la raíz solo abajo/derecha (5px).
- Más separación en los bordes derecho e inferior sin cambiar el tamaño de la ventana.

## [0.5.10] - 2026-11-25

### Changed
- Margen general reducido a **5px** en toda la ventana (raíz, paneles, títulos, barras, pestañas y grid).
- Ventana ajustada a **710×620**: menos espacio arriba/izquierda y algo más de alto abajo para que no se corte el personaje.

## [0.5.9] - 2026-11-25

### Changed
- Margen general unificado con `--arpginv-space` (10px) en raíz, separación de paneles, títulos, barra de peso, pestañas, info de zona y grid. Eliminado el padding doble del contenido de la ventana.
- Ancho de los espacios de arma aumentado a **112px** (alto 150px).
- Las imágenes de las armas vuelven a **rellenar todo el slot** (`object-fit: cover`, sin padding).
- Ventana ajustada a **740×600** teniendo en cuenta el nuevo ancho del grid con padding uniforme.

## [0.5.8] - 2026-11-25

### Changed
- Ancho de los slots de arma aumentado a **96px** (alto 150px).
- Las imágenes equipadas en esos slots usan `object-fit: contain` con padding: se rellena el espacio pero se ve el arma completa, sin tanto zoom.
- Añadidos espacios reservados para datos del arma equipada: a la **derecha de `mainhand`** y a la **izquierda de `offhand`**. `ammo` no lleva espacio. El contenido se detallará en M6.
- La barra de peso y la fila de armas mantienen un ancho fijo igual al grid principal, también al cambiar a Backpack o Quiver.
- Márgenes generales ampliados (12px) y separación entre paneles (14px); ventana ajustada a 740×610.

## [0.5.7] - 2026-11-25

### Changed
- Eliminado el texto "Armas" y el fondo/borde de la barra de armas: ahora solo se ven los espacios de los slots.
- Slots de arma sin degradado, con contorno sutil y ancho aumentado a **84px** (alto 150px); municiones sigue en 44×44.
- Ventana reducida a **730×600** para ajustarla al contenido y quitar el espacio sobrante a la derecha.

## [0.5.6] - 2026-11-25

### Changed
- La barra de armas vuelve a estar **encima del grid** del inventario (antes estaba al costado).
- Los slots de arma conservan su alargado vertical (150px de alto) pero con más anchura: **72px** (antes 58px).
- Municiones sigue como cuadro pequeño (44×44) centrado junto a la secundaria.
- El grid mantiene su tamaño exacto (`max-content`), sin excederse.

## [0.5.5] - 2026-11-25

### Changed
- La barra de armas se mueve al **costado derecho del grid** (referencia Stoneshard), como columna vertical.
- Corregida la orientación de los slots alargados: `mainhand` y `offhand` son ahora **verticales (58×150)**, no horizontales.
- `ammo` permanece como cuadro pequeño (44×44) centrado junto a `offhand`.
- El grid y el panel del inventario usan `width: max-content`: ocupan exactamente el total de celdas y no se exceden.

## [0.5.4] - 2026-11-25

### Changed
- `mainhand`, `offhand` y `ammo` se muestran ahora en una barra propia encima del grid del inventario (antes en la fila inferior del panel de equipo).
- Arma principal y Arma secundaria usan slots alargados (150×58); Municiones es un cuadro pequeño (44×44) centrado junto a la secundaria.

### Removed
- Eliminado el slot de Distancia (`ranged`) del modelo y de la UI. Los ítems que estuvieran equipados ahí se normalizan y vuelven al inventario automáticamente.

## [0.5.3] - 2026-11-25

### Fixed
- La fila de armas (Arma principal, Arma secundaria, Distancia y Municiones) ya no queda cortada: tiene barra propia, slots de 52px y más separación del borde.
- El arte del actor ahora se renderiza como `<img>` real dentro del panel (antes solo como fondo CSS), con fallback al token y a `mystery-man.svg`.
- Reducido el velo oscuro para que la imagen del actor sea visible.
- Ampliada la ventana a 900×640 y el panel 9:16 a 315×560.

## [0.5.2] - 2026-11-25

### Changed
- Rediseñado el layout a dos columnas: panel de equipo a la izquierda (proporción 9:16) e inventario a la derecha, evitando que el grid quede fuera de la ventana.
- Ampliada la ventana por defecto a 800×540.
- El fondo del panel usa el arte del actor (`actor.img`, con fallback al token) con velo más claro para que la imagen sea visible.
- Reubicados los 14 slots para la nueva altura 9:16.

## [0.5.1] - 2026-11-25

### Changed
- Rediseñado el panel de equipo como silueta vertical con retrato del actor de fondo y velo opaco.
- Ampliado de 8 a 14 slots: izquierda (Cabeza, Cuello, Hombreras, Cuerpo, Espalda, Manos), derecha (Pantalones, Zapatos, Anillo 1, Anillo 2) e inferior central (Arma principal, Arma secundaria, Distancia, Municiones).
- Slots más vistosos: borde por rareza, código corto, etiqueta visible, glow al hover y fondo degradado.
- El inventario principal (pestañas + grid) queda debajo del panel de equipo.

### Fixed
- La migración añade los slots nuevos sin perder los equipamientos existentes.

## [0.5.0] - 2026-11-25

### Added — M5 Equipment & containers
- Equipment slots (`head`, `neck`, `body`, `mainhand`, `offhand`, `ring1`, `ring2`, `feet`) with drag & drop in both directions.
- Container sub-grids (`Backpack` 6×4, `Quiver` 2×4) with tabs; items can be dropped onto a tab to auto-place into that container.
- Per-zone volume indicator (used/total cells) and per-zone weight; global encumbrance bar now flags overweight.
- Inventory schema v2 with migration from v1 and pruning of stale ids across main grid, containers and equipment.
- Tests for slot/container lookup, cross-zone removal and volume calculation (19 total).

### Removed
- GM item-size editing from the inventory context menu/double-click (deferred to a later milestone).
- Dead code: placeholder Handlebars template, unused `debug` setting/localization, unused version constant/logger helper and unused placement helpers.

### Fixed
- Dragging an item out of an equipment slot no longer leaves a stale slot reference.
- Cancelled drags from equipment slots now clear highlight and dragging state.

## [0.4.13] - 2026-11-25

### Fixed
- Redesigned drag target detection: grid cells are now explicitly positioned and hit-testing uses viewport geometry, so `data-x/y` always matches the visible cell (fixes “Cannot place item here” on free cells).
- Removed double-swap of rotated item dimensions during inventory normalization.
- Coerced saved coordinates/dimensions with `Number()` instead of `Number.isFinite()` on raw values; string placements no longer collapse to `(0,0)`.
- Clamped placements to grid bounds, repaired stale/overlapping placements via auto-place, and normalized capacity values saved as strings.
- Resizing an item (GM) now invalidates and re-auto-places it instead of leaving an overlapping placement.
- Fixed duplicate “Inventory (B)” button injected into the inventory window itself.
- Avoided double B-key handling (official keybinding + fallback) and cleaned up the temporary rotation listener on close.

### Added
- Pure grid-geometry helper with regression tests for gap/bounds hit-testing.
- Regression tests for string coords, clamped placement and rotated dimensions.

## [0.4.12] - 2026-11-25

### Fixed
- Coerced placement coordinates to numbers (fixes cannot place).

## [0.4.11] - 2026-11-25

### Changed
- Migrated codebase to TypeScript.
- Fixed placement dimension normalization.

## [0.4.10] - 2026-11-25

### Debug
- Added dragover clientX/Y and cell rect logging.

## [0.4.9] - 2026-11-25

### Debug
- Added dragover debug info (occupied cell).

## [0.4.8] - 2026-11-24

### Debug
- Added placement debug info (canPlace).

## [0.4.7] - 2026-11-24

### Debug
- Added drop logging/notifications to diagnose placement.

## [0.4.6] - 2026-11-24

### Fixed
- Restored base cell styling (visible grid).
- Drop placement notification when invalid.

## [0.4.5] - 2026-11-24

### Fixed
- Drag highlight now uses cell hit-testing (more reliable).

## [0.4.4] - 2026-11-24

### Fixed
- Drag highlight now paints target cells directly (inline styles).
- Item image covers entire item border.

## [0.4.3] - 2026-11-24

### Changed
- Drag highlight now only on target cells (no general border).
- Items show image only; name appears as tooltip on hover.

## [0.4.2] - 2026-11-24

### Improved
- Drag & drop now highlights target cells (green/red) based on item size.

## [0.4.1] - 2026-11-24

### Fixed
- Drag & drop now works (coordinate-based cell detection).
- Item images displayed.
- Item grid size editable via double-click/context menu (GM).

## [0.4.0] - 2026-11-24

### Added
- M4 drag & drop: move items with snap/validation, rotation (R), stacking and auto-placement.

## [0.3.3] - 2026-11-24

### Removed
- GM "Edit capacity" button (capacity not editable from UI).

## [0.3.2] - 2026-11-24

### Fixed
- B key now opens inventory (official keybinding + fallback).
- Strength mode now uses dnd5e carry capacity (encumbrance.max).
- Added GM "Edit capacity" dialog.

## [0.3.1] - 2026-11-23

### Fixed
- Keybinding B now targets the controlled token's actor (or user character).

## [0.3.0] - 2026-11-23

### Added
- M3 inventory UI: ApplicationV2 window, dynamic grid, rarity styling, GM edit size dialog, weight bar.
- Actor sheet button to open inventory (B keybinding).

## [0.2.0] - 2026-11-23

### Added
- M2 grid engine: occupancy, collision, rotation, snap, stack-aware placement, split.
- Keybinding `B` to open inventory (placeholder app).
- Unit tests (7) for grid engine.

## [0.1.0] - 2026-11-23

### Added
- M1 data model & persistence: capacity per actor, item grid/stack, versioned flags, migration.
- Global settings for capacity (mode, cols, rows, maxWeight).
- Sync hooks for actor/item create/delete.
- Unit tests (Vitest) for grid model.

### Changed
- Milestone plan updated to M0–M10.

## [0.0.1] - 2026-11-23

### Added
- Bootstrap of the module planning and repository (public).
- Initial scaffold (M0): Vite build, CI, manifest, placeholder app.

[Unreleased]: https://github.com/MMillones9914/arpg-inventory/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/MMillones9914/arpg-inventory/releases/tag/v0.0.1
