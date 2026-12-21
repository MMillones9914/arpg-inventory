# Milestones

Plan de hitos del módulo. Cada hito cumplido incrementa la versión MINOR (0.x.0). La 1.0.0 culmina el proyecto.

Leyenda de estado: 🔲 To do · 🔄 In progress · ✅ Done

## M0 — Bootstrap & tooling (0.0.1) ✅
- [x] Documentación base (AGENT.md, CHANGELOG.md, README.md, milestones.md)
- [x] Scaffold del módulo (module.json, package.json, .gitignore)
- [x] Estructura de carpetas scripts/templates/styles/lang
- [x] Logger, constantes, settings
- [x] App vacía (ApplicationV2) renderizable
- [x] Integración mínima con dnd5e (hook de carga)
- [x] Repo público + CI release workflow

## M1 — Data model & persistence (0.1.0) ✅
- [x] Modelo de capacidad por actor (cols, rows, maxWeight, mode)
- [x] Modelo de item (grid w×h, rotatable; stack current/max)
- [x] Persistencia en flags versionada + migración
- [x] Settings globales de capacidad
- [x] Hooks de sincronización (createActor/createItem/deleteItem)
- [x] Tests unitarios (Vitest)

## M2 — Grid engine (0.2.0) ✅
- [x] Algoritmo de ocupación de celdas
- [x] Colisión y validación de colocación
- [x] Rotación 90° y snap a grid
- [x] Stack-aware placement y split
- [x] Keybinding B para abrir inventario (placeholder)
- [x] Tests unitarios del engine (7)

## M3 — Inventory UI (ApplicationV2) (0.3.0) ✅
- [x] Ventana de inventario con HBS/CSS grid
- [x] Grid dinámico según capacidad
- [x] Render de raridad (borde/glow)
- [x] Menú contextual (GM) editar tamaño
- [x] Barra de carga (peso)
- [x] Botón en ficha de actor para abrir (B)

## M4 — Drag & Drop (0.4.0) ✅
- [x] DnD con snap, preview, validación
- [x] Rotación con tecla, cancelación (fix fiabilidad R en 0.10.7, rotación persistente en 0.10.9, auto-hueco al rotar en 0.10.10 y rotación visual de imagen en 0.10.11)
- [x] Apilado automático y split (stack)
- [x] Auto-colocación inicial de items
- [x] Correcciones de colocación/hit-testing y normalización (0.4.13)

## M5 — Equipment & containers (0.5.0) ✅
- [x] Slots de equipo (8 slots, drag & drop bidireccional)
- [x] Contenedores (sub-grid): Backpack y Quiver con pestañas
- [x] Peso/volumen por zona y barra de encumbrance global
- [x] Esquema v2 con migración desde v1
- [x] Edición de tamaño de item eliminada del menú del inventario (se pospone)
- [x] Rediseño visual del panel de equipo a silueta vertical con 14 slots (0.5.1)
- [x] Layout horizontal equipo (9:16) + inventario a la derecha con arte del actor (0.5.2)
- [x] Corrección de fila de armas y visibilidad del arte del actor (0.5.3)
- [x] Barra de armas sobre el grid (principal/secundaria alargadas + munición centrada) y slot de distancia eliminado (0.5.4)
- [x] Barra de armas al costado del grid, slots alargados verticalmente y grid ajustado a su tamaño total (0.5.5)
- [x] Barra de armas de vuelta encima del grid, slots verticales más anchos (0.5.6)
- [x] Barra sin texto ni fondo, slots como espacios más anchos y ventana ajustada al contenido (0.5.7)
- [x] Espacios de datos junto a cada arma, imagen sin zoom excesivo, barra de peso fija y márgenes profesionales (0.5.8)
- [x] Margen general unificado, imagen de armas a pantalla completa y slots más anchos (0.5.9)
- [x] Margen general de 5px y ventana con más alto para no cortar el personaje (0.5.10)
- [x] Contenido anclado arriba-izquierda con margen solo abajo/derecha (0.5.11)
- [x] Margen superior/izquierdo de 2px para equilibrar el contenido (0.5.12)
- [x] Margen superior/izquierdo ampliado a 7px (0.5.13)

## M6 — D&D 5e integration (0.6.0) ✅
- [x] Contenido de los espacios de datos del arma equipada (derecha de principal, izquierda de secundaria)
- [x] Capacidad dinámica desde Fuerza (encumbrance.max o STR × 15)
- [x] Tamaños por defecto por tipo dnd5e
- [x] Sync de items, attunement, usos (hook `updateItem` + refresh)
- [x] Permisos (edición solo GM)

## M7 — UX, accessibility & theming (0.7.0) ✅
- [x] Búsqueda y filtros (nombre, tipo, rareza, zona) con contador y resaltado (0.7.0)
- [x] Atajos de teclado: B, R, Esc, 1/2/3, Tab, Enter + panel de ayuda (0.7.0)
- [x] Tooltips ricos con ratón y teclado, sin `title` nativo (0.7.0)
- [x] Temas claro/oscuro + alto contraste con variables CSS (0.7.0)
- [x] Sonidos configurables con assets de Foundry (0.7.0)
- [x] Accesibilidad: aria-label, foco visible y navegación por teclado (0.7.0)
- [x] Placeholders con icons core de Foundry para slots, armas y zonas; `legs` sustituido por `wrist`/`waist` (0.7.1)
- [x] Disponibilidad de zonas por contenedor poseído, icono `main` a color y placeholders de armas a pantalla completa (0.7.2)
- [x] Pestañas inactivas visibles con alerta, icono del contenedor y backpack por tipo `container` (0.7.3)
- [x] Zonas dinámicas por contenedor con capacidad derivada (4 lb/celda) y límite configurable del GM (0.7.4)
- [x] Quiver como slot 1×2 con capacidad de 20 flechas, munición 1×2 e intercambio de posiciones entre bolsas (0.7.5)
- [x] Reordenación de pestañas de contenedores arrastrando una sobre otra, con orden persistente (0.7.6)
- [x] Filtro de tipos: hechizos, rasgos, clases, subclases, especies, antecedentes y demás objetos no físicos quedan fuera del inventario (0.7.7)
- [x] Organizador de inventario por categoría/tamaño/rareza con empaquetado best-fit y rotación automática; clic ordena la zona activa y Shift+clic todas; si no caben todos los objetos, no modifica nada (0.10.13)
- [x] Fondos por tema (`background/white-background.jpg` claro, `background/dark-background.webp` oscuro) y legibilidad mejorada en buscador/filtros/shortcuts (0.10.14, fix empaquetado 0.10.15, fix aplicación CSS 0.10.16, ajuste escala 0.10.17, ventana fija y overlay claro 0.10.18, legibilidad ARPG Propiedades 0.10.19)
- [x] Papelera temporal 6x6 dockeada al inventario, con eliminación confirmada y advertencia al cerrar (0.10.20, fixes dock/retorno 0.10.21, retorno estable 0.10.22, fix sticky trash 0.10.23, trash vs equipped stale 0.10.24, drop trash robusto/weapon-set stale 0.10.25, ruta dedicada move-to-trash 0.10.26, papelera reconstruida 0.10.27, reescritura completa 0.10.28, reescritura v14-safe 0.10.29, rebind drop/payload 0.10.30, rebind por render 0.10.31, capture documento + fix warning dnd5e 0.10.32, trash como zona integrada 6x6 0.10.33, fix drop timing 0.10.34, rebuild como grid integrado 0.10.35, fallback id/uuid/json 0.10.36, fix sticky+repair 0.10.37, ventana real 6x6 con devolver/borrar/aviso de cierre 0.11.2)

## M8 — Multiplayer, permissions & sync (0.8.0) ✅
- [x] Permisos GM/Jugador: el GM edita cualquier actor, el jugador solo los suyos; observadores en solo lectura (0.8.0)
- [x] Sync sin race conditions: revisión monótona en cada escritura (`revision`/`updatedBy`/`updatedAt`) y hooks que solo normalizan desde el cliente que hizo el cambio (0.8.0)
- [x] Manejo de conflictos: escritura rezagada se rechaza con aviso y se recarga la versión ganadora (0.8.0)
- [x] Corrección de peso: el grid principal se deriva de la capacidad de carga a 4 lb/celda (300 lb → 75 espacios), con reflow de colocaciones (0.8.1)
- [x] Grid de ancho fijo: 10 columnas siempre, filas según capacidad; ancho del panel estabilizado para que nada se oculte (0.8.2)
- [x] Scroll vertical del contenido y eliminación del encabezado "Inventario" para grids altos (0.8.3)
- [x] Sincronización real con dnd5e: mover un objeto a un contenedor escribe `system.container` y evita duplicados entre zonas (0.8.4)
- [x] Equipamiento sincronizado: `system.equipped` se refleja en los slots y los objetos equipados salen del inventario (0.8.5)
- [x] Panel único de información de armas/escudos/reliquias entre manos; maestría resaltada, daño y propiedades (0.8.6)
- [x] Armas de dos manos ocupan ambos slots; versátiles conmutan entre 1 y 2 manos (0.8.6)
- [x] Réplica en plomo del arma a dos manos en la secundaria; botón de manos sobre la imagen y panel de datos completo con scroll (0.8.7)
- [x] Descripciones al pasar el mouse por propiedades, maestría y daño; lista de propiedades; sin usos; dado versátil y modo de ataque de dnd5e sincronizados al cambiar de manos (0.8.8)
- [x] Bloque de propiedades una por línea, distancia de arrojo en `thr`, alcance normal separado, sin fila de manos y lectura de ataque desde actividades de dnd5e 6.x (0.8.9)
- [x] Información ordenada y contrastes corregidos en temas light/dark/high-contrast: daño, AC y maestría legibles, scrollbar visible (0.8.10)
- [x] Sin CA ni fila extra de daño alternativo; alcance cuerpo a cuerpo, bloques verticales con títulos en negrita y una sola propiedad también debajo del título (0.8.11)
- [x] Sin fila de ataque: el daño incluye modificadores del actor; listas sin viñetas ni puntitos y valores con color más claro (0.8.12)
- [x] Tooltip mínimo (nombre, rareza con color, tipo, equipado y cantidad) y doble clic para abrir la ficha del objeto en Foundry (0.8.13)
- [x] Botón `Dimensiones` en la ficha de cada objeto con ventana para editar el tamaño en formato `WxH`; el cambio se guarda en el flag del item y reubica el objeto en todas las zonas (0.8.14)
- [x] `ARPG Propiedades` reemplaza al botón anterior: dimensiones, checkbox `Estaqueable` y `Límite` condicional; entrada también en el menú de 3 puntos con icono `stone-path.svg`; badge `xN` siempre en objetos apilables (0.8.15)
- [x] Corrección del control `ARPG Propiedades`: se elimina el botón suelto de la cabecera y la entrada vive solo en el menú nativo de 3 puntos de Foundry 14+, con el SVG a tamaño de icono de menú (0.8.16)
- [x] Límite de apilamiento autoritativo: exceso de cantidad se divide en stacks nuevos (5 + 1) sin agrandar el límite; texto blanco en modo oscuro (0.8.17)
- [x] Fusión al soltar stacks: 4 + 4 con límite 8 se unen en uno solo; 5 + 5 llenan uno a 8 y dejan 2 en otro stack (0.8.18)
- [x] Sincronización del conteo del placement con la cantidad real del Item: 8 + 1 con límite 10 fusiona en 9 (0.8.19)
- [x] Menú contextual de Foundry al clic derecho y división con Shift (mitad redondeada arriba) o Ctrl (uno) al arrastrar stacks (0.8.20)
- [x] Menú contextual con las opciones reales de dnd5e (ver, editar, equipar, favorito…) y división de stacks sin renders intermedios (0.8.21)
- [x] Menú contextual persistente por ventana: corrige el error `this[#element] is undefined` al hacer clic derecho (0.8.22)
- [x] Compatibilidad con los getters de dnd5e (`actor`/`app`) y fallback seguro si falla la construcción del menú (0.8.23)
- [x] Dos sets de armas `I`/`II` sobre la descripción: al cambiar de set se equipan sus armas y se devuelven a la mochila las del set anterior, sin tocar armaduras ni accesorios (0.8.24)
- [x] Tres sets de armas `I`/`II`/`III` a ancho completo; las armas de sets no activos se quedan guardadas en su set en vez de volver a la mochila (0.8.25)
- [x] Vuelta a 2 sets `I`/`II` a ancho completo; las armas guardadas solo en el set III retirado vuelven al inventario principal al migrar (0.8.26)
- [x] 0.9.0 refactor de rendimiento/mantenibilidad: batch de updates embebidos, plantilla Handlebars shell, SCSS source compilado en build

## M9 — Public API & extensibility (0.10.0) ✅
- [x] API pública documentada en `docs/api.md` y expuesta en `game.modules.get('arpg-inventory').api` / `globalThis.arpgInventory`
- [x] Hooks propios: `arpgInventory.ready`, `arpgInventory.inventorySaved`, `arpgInventory.inventorySaveConflict`
- [x] Compatibilidad para otros módulos: open/close/toggle inventory, lectura/escritura de inventario, grid/stack/properties de items, permisos y clase `InventoryApp`

## M10 — Polish, performance & release (1.0.0) 🔲
- [ ] Performance y accesibilidad final
- [ ] Documentación de usuario
- [ ] Empaquetado y release


## M10 — Monedas (base) (completado)
**Objetivo:** representar monedas del actor como objetos físicos en el inventario, con configuración visual/tamaño por rangos.

### Entregables
- [x] Menú de settings (mundo) para configurar monedas (PP/GP/EP/SP/CP): imagen, habilitado y 3 rangos por cantidad (Poco/Medio/Alto) con umbral y tamaño WxH.
- [x] Monedas visibles en el inventario principal como stacks virtuales basados en `actor.system.currency` (fuente de verdad dnd5e), con icono y cantidad.
- [x] Tamaño del stack de moneda según rango actual de cantidad.
- [x] Resumen de monedas (icono + cantidad) en la barra de info del inventario.
- [x] Validación de espacio: si no cabe el stack de monedas (al aumentar cantidad/rango), se bloquea el aumento de moneda.

### Criterios de aceptación
- [x] Con umbral configurado (ej. 50 o menos) la moneda usa el tamaño configurado (ej. 2x2) y la imagen configurada.
- [x] Si no hay espacio en la grilla, no se puede recibir más monedas de ese tipo (bloqueo en actualización de currency).
- [ ] Validación UX fina pendiente en Foundry real (configurar por moneda en mesa real, casos de bordes de rango/cambio de config).

## M10 — Sincronización automática de sets de armas (0.11.3) ✅
**Objetivo:** los sets I/II del inventario deben reflejar siempre qué armas están realmente equipadas en dnd5e, incluso si otro módulo cambia el equipo (ej. HUD tipo BG3), sin integración directa con ese módulo.

### Entregables
- [x] Helper puro que deriva manos principales/secundarias desde `system.equipped` (incluye armas de dos manos y escudos).
- [x] Al detectar armas equipadas que ya estaban guardadas en un set, ese set pasa a ser el activo; si no coincide con ninguno, se actualiza el set activo.
- [x] Un arma equipada nunca queda reservada simultáneamente en dos sets.
- [x] Los hooks guardan el flag del actor aunque el cambio de equipo lo haya hecho otro usuario/módulo; los writes propios están marcados para no reprocesarlos.

### Criterios de aceptación
- [x] Cambiar de set en un módulo externo actualiza la barra de armas y el set activo del inventario sin recargar.
- [x] Los sets guardados se conservan al desequipar todas las armas.
- [x] Tests unitarios del helper y de la integración con `getActorInventory`.

## M10 — Set desarmado (0.11.4) ✅
**Objetivo:** recuperar un tercer set de armas, pero reservado únicamente para el ataque desarmado.

### Entregables
- [x] Set III con icono de puño; al activarlo se muestra un ataque desarmado virtual en la mano principal (sin crear objeto real).
- [x] El set III no puede contener armas reales; equipar un arma externamente vuelve a los sets I/II.
- [x] Migración de armas antiguas guardadas en el set III retirado vuelta al inventario principal.

### Criterios de aceptación
- [x] Al pulsar III, las armas equipadas se desequipan y aparece el puño en la mano principal.
- [x] El panel de información del arma muestra el ataque desarmado (daño base y alcance).
- [x] Tests de normalización, migración y sincronización con el set III.

## M10 — Ataque desarmado real y rendimiento (0.11.5) ✅
**Objetivo:** el tercer set debe usar un objeto **real** del inventario del actor (no uno sintético) y la interfaz debe responder más rápido.

### Entregables
- [x] Detección del Item real del actor con nombre "Unarmed Strike"/"Ataque desarmado" o similar, sin crear ningún documento nuevo.
- [x] Ese Item se aparta del grid/sets I-II y se reserva exclusivamente en el set III; al activarlo se equipa en la mano principal.
- [x] Botón del set III con SVG inline del puño, sin texto "III"; nombre real disponible en tooltip/ARIA.
- [x] Menos escrituras del flag: el render solo guarda cuando auto-placement o monedas cambian el layout.
- [x] Refreshes de hooks coalescionados y menos lecturas repetidas de `getActorInventory` en drags y atajos.

### Criterios de aceptación
- [x] Si el actor tiene un Item "Unarmed Strike", aparece reservado en el tercer set sin duplicarse en la mochila.
- [x] El botón muestra únicamente el icono SVG y al pulsarlo se equipa ese item real.
- [x] Las armas normales siguen alternando entre I y II desde `system.equipped`.
- [x] Tests de detección, reserva, SVG inline y sincronización.

## M10 — Persistencia del item desarmado (0.11.6) ✅
**Objetivo:** el item colocado en el set III debe permanecer ahí aunque se cambie a otro set.

### Entregables
- [x] El ID guardado en `weaponSets.sets.III.mainhand` es autoritativo: no se reemplaza por otra detección por nombre en cada lectura.
- [x] Al cambiar a I/II, el item se desequipa pero sigue reservado en III y fuera del grid.
- [x] Regresión cubierta con dos items cuyos nombres coinciden.

### Criterios de aceptación
- [x] Colocar un item en III y cambiar de set no lo devuelve al inventario.
- [x] Al volver a III se vuelve a equipar el mismo documento elegido.

## M11 — Rotación, eliminación e información de monedas (0.11.7) ✅
**Objetivo:** las monedas siguen siendo tokens virtuales respaldados por `actor.system.currency`, pero se comportan como el resto del inventario: se pueden rotar, eliminar y consultar su información general.

### Entregables
- [x] Rotación persistente de cada pila virtual mediante `placement.rotated` y huella `WxH` intercambiada; compatible con el arrastre (`R`) y con el recálculo del grid.
- [x] Menú contextual de monedas con información, rotación y eliminación, respetando permisos de edición.
- [x] Eliminar una pila resta su cantidad de `actor.system.currency` tras confirmación, sin crear Items reales ni dejar placements huérfanos.
- [x] Popup de información general con total de monedas, valor en gp y desglose por moneda, abierto desde el contador y desde el menú de la pila.
- [x] Tooltip específico para pilas de monedas y estilo legible en temas claros/oscuros.
- [x] Tests de helpers puros, menú contextual, rotación, eliminación y popup.

### Criterios de aceptación
- [x] Una pila 1×2 se rota a 2×1, se guarda y conserva su orientación al reabrir el inventario o al recibir más monedas.
- [x] Eliminar una pila reduce la cantidad real del actor y la pila desaparece tras el render; cancelar la confirmación no cambia nada.
- [x] El contador a la derecha de `Cells/Weight` abre el popup con el total y el desglose de las cinco monedas.

## M11 — Ajuste de tooltip y arte rotado (0.11.8) ✅
**Objetivo:** evitar información repetida y que la rotación no degrade visualmente la moneda.

### Entregables
- [x] El tooltip de monedas muestra una sola cantidad (el total de `system.currency`) y ya no repite el `amount` de la pila ni la pista de clic derecho.
- [x] La rotación sigue siendo real en el grid (`placement.rotated` + `WxH`), pero el `<img>` no se gira: mantiene su proporción y llena el marco intercambiado.
- [x] Imagen en capa inferior y badges/marca de rotación por encima (`z-index: 2`), sin salirse del recuadro.

### Criterios de aceptación
- [x] Al pasar el mouse sobre una pila de 50 monedas dentro de un total de 120, aparece solo `Cantidad: 120` una vez.
- [x] Una pila rotada 2×1 muestra el icono sin deformación y la insignia `xN` dentro de la celda.

## M12 — Fluidez de sets de armas y uso directo (0.11.9) ✅
**Objetivo:** que los sets I/II/III se comporten como un intercambio de manos fiable y que los datos/clics del arma sean útiles.

### Entregables
- [x] Al cambiar entre I, II y III se desequipan los restos reales de armas/unarmed que sigan `equipped` en dnd5e; el item de Unarmed Strike solo pertenece al set III.
- [x] `syncWeaponSetsFromEquipment()` corrige el estado mixto "puño + arma normal equipados" y no desarma los sets por culpa de ese residuo.
- [x] El daño mostrado en el panel resuelve tokens como `@mod` y `@prof` usando el actor real; no duplica `@mod` si ya venía en la fórmula.
- [x] Clic normal sobre un arma equipada dispara el flujo genérico de uso/ataque de Foundry/dnd5e (`item.use`/`roll`), sin romper el arrastre.
- [x] Tests de regresión para tokens de daño y para la exclusión unarmed/arma normal.

### Criterios de aceptación
- [x] Cambiar de III a I/II y volver a III no desequipa ni mueve armas ajenas; el puño solo queda equipado en III.
- [x] Un arma con fórmula `1d8 + @mod + @prof` muestra valores numéricos reales (ej. `1d8 + 3 + 2`) en vez de literales.
- [x] Un clic corto sobre un arma equipada abre el flujo de uso/ataque; arrastrarla no dispara ese flujo.

## M13 — Dado de artes marciales del monje (0.11.10) ✅
**Objetivo:** que el daño del ataque desarmado muestre el dado real del actor en vez de una referencia interna de dnd5e.

### Entregables
- [x] Resolver `scale.monk.die` (con o sin `@`, como texto `1d6` o como número de caras) desde `actor.system.scale.monk`.
- [x] Mostrar `1d6 + 3` en el panel cuando el monje tenga el dado de artes marciales nivel 1d6 y DES +3.
- [x] Test puro de regresión con un Item de Unarmed Strike con finesse.

### Criterios de aceptación
- [x] Ningún arma del inventario muestra `scale.monk.die` literalmente en la línea de daño.

## M14 — Dato real del dado monje y silencio del inventario (0.11.11) ✅
**Objetivo:** corregir el dado mostrado para el ataque desarmado del monje y quitar cualquier feedback de audio del inventario.

### Entregables
- [x] Leer `actor.system.scale.monk.die` como el objeto real de dnd5e (`faces`, `number`, `modifiers`), además de formatos de texto/número, sin caer en un `1d4` arbitrario.
- [x] Respetar el prefijo numérico de las fórmulas de dnd5e (`1@scale.monk.die`) para mostrar `1d6 + 3` y no `11d6` ni `1d4 + 3`.
- [x] Eliminar el helper `src/utils/sound.ts`, el setting `sounds`, sus claves de idioma y todas las llamadas de audio de la app y los atajos.
- [x] Test de regresión con la forma real del dato del actor y la fórmula original del Item desarmado.

### Criterios de aceptación
- [x] Un monje con dado de artes marciales `d6` y DES +3 muestra `1d6 + 3` en el panel.
- [x] El inventario no reproduce sonido al abrirlo, cerrarlo, equipar, colocar, apilar ni al fallar una acción.

## M15 — Traducción total de tokens de daño (0.11.12) ✅
**Objetivo:** que ninguna fórmula de daño muestre tokens `@` sin resolver, usando los datos reales de dnd5e como fuente de verdad.

### Entregables
- [x] Resolver `@mod`, `@prof`/`@pb`, `@abilities.<key>.mod`, `@scale.*` y cualquier otra ruta desde `getRollData()` del Activity, Item y actor, con fallback a `system` y a los helpers puros.
- [x] Leer también las fórmulas persistidas en `damage.base.custom.formula`, no solo el getter `formula` de dnd5e.
- [x] Sustituir tokens desconocidos por `0` y limpiar signos, de modo que la línea de daño nunca contenga un `@`.
- [x] Tests para ataque desarmado real, fórmulas personalizadas, estadísticas varias y tokens desconocidos.

### Criterios de aceptación
- [x] `1@scale.monk.die + @mod` se muestra como `1d6 + 3`, sin la palabra `mod` ni duplicar el modificador.
- [x] Fórmulas con `@prof`, `@level`, `@attributes.prof` o `@abilities.str.mod` muestran números reales del actor.

## M16 — Sin daño normal duplicado en el monje (0.11.13) ✅
**Objetivo:** que el ataque desarmado del monje no repita el daño base `1 + mod` cuando las artes marciales ya aportan el dado.

### Entregables
- [x] Detectar fórmulas con `scale.monk.die` y descartar el bonus sobrante `1 + @mod` que dnd5e deja del daño normal.
- [x] Resolver siempre la fórmula principal antes de concatenar bonuses, para que ningún `@mod` quede sin traducir.
- [x] Tests de regresión con bonus duplicado y con bonus real añadido.

### Criterios de aceptación
- [x] El panel muestra `1d6 + 3` (o el dado real correspondiente) y no `1 + mod + 1 + 3`.
- [x] Un arma con bonus de daño legítimo sigue mostrando ese bonus añadido al final.

## M17 — Sin duplicidad en la línea de daño (0.11.14) ✅
**Objetivo:** que la línea de daño no repita la misma información cuando la fórmula base y los modificadores contienen los mismos términos.

### Entregables
- [x] Helper `combineDamageText()` que normaliza, compone y deduplica términos numéricos al mostrar `damage` y `damageModifiers`.
- [x] Uso del helper en el panel de equipo, manteniendo intacta la fuente de datos de dnd5e.
- [x] Tests de regresión para duplicados, fórmulas pegadas y bonuses legítimos.

### Criterios de aceptación
- [x] El ataque desarmado muestra `1 + 3` una sola vez, nunca `1 + 3 1 + 3`.
- [x] Un bonus de daño distinto (`+1`) sigue añadiéndose al final de la fórmula.
