import { COIN_KEYS, DEFAULT_COIN_CONFIG, normalizeCoinConfig, type CoinConfigMap, type CoinKey } from '../data/coins';
import { MODULE_ID } from '../constants';

export class CoinConfigApp extends (foundry as any).applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 'arpg-inventory-coin-config',
    classes: ['arpg-inventory', 'arpg-coin-config'],
    window: { title: 'ARPG Inventory - Coins', resizable: true },
    position: { width: 860, height: 720 as any }
  };

  get title() {
    try { return (game as any).i18n?.localize?.('ARPGINV.Coins.ConfigTitle') || 'Coin settings'; }
    catch (_e) { return 'Coin settings'; }
  }

  _readConfig(): CoinConfigMap {
    try {
      return normalizeCoinConfig((game as any).settings?.get?.(MODULE_ID, 'coinConfig'));
    } catch (_e) {
      return normalizeCoinConfig(DEFAULT_COIN_CONFIG);
    }
  }

  async _renderHTML() {
    const cfg = this._readConfig();
    const root = document.createElement('form');
    root.className = 'arpg-coin-config__form';
    root.innerHTML = `
      <p class="arpg-coin-config__hint">Activa cada moneda para configurarla. Cada rango usa su propio icono y tamaño (WxH). El "icono principal" es el que se muestra en el contador de monedas (a la derecha de Cells/Weight). "Máx. stack" define cuántas monedas caben por stack físico en la grilla.</p>
      <div class="arpg-coin-config__list"></div>
      <footer class="arpg-coin-config__footer">
        <button type="button" data-action="reset" class="arpginv-btn">Restablecer</button>
        <button type="submit" class="arpginv-btn arpginv-btn--primary">Guardar</button>
      </footer>
    `;
    const list = root.querySelector('.arpg-coin-config__list')!;

    for (const key of COIN_KEYS) {
      const c = cfg[key];
      const card = document.createElement('section');
      card.className = `arpg-coin-config__card${c.enabled ? ' is-enabled' : ''}`;
      card.dataset.key = key;
      card.innerHTML = `
        <label class="arpg-coin-config__head">
          <input type="checkbox" name="${key}.enabled" ${c.enabled ? 'checked' : ''} />
          <img class="arpg-coin-config__icon" src="${escapeHtml(c.mainImg)}" alt="" />
          <span class="arpg-coin-config__title">${escapeHtml(c.name)} <small>(${key.toUpperCase()})</small></span>
          <span class="arpg-coin-config__spacer"></span>
          <span class="arpg-coin-config__toggle-hint">${c.enabled ? 'Configuración visible' : 'Activar para configurar'}</span>
        </label>
        <div class="arpg-coin-config__body" ${c.enabled ? '' : 'hidden'}>
          <div class="arpg-coin-config__row">
            <label class="arpg-coin-config__field">
              <span>Icono principal (contador)</span>
              <div class="arpg-coin-config__imgrow">
                <input type="text" name="${key}.mainImg" value="${escapeAttr(c.mainImg)}" />
                <button type="button" class="arpginv-btn" data-action="pick-image" data-target="${key}.mainImg" data-preview="${key}-main-preview">Imagen</button>
              </div>
            </label>
            <label class="arpg-coin-config__field arpg-coin-config__field--small">
              <span>Máx. por stack</span>
              <input type="number" min="1" max="9999" step="1" name="${key}.stackMax" value="${c.stackMax}" />
            </label>
          </div>

          ${rangeBlock(key, 'Poco', 'low', c.low.max, c.low.w, c.low.h, c.low.img, 'Cantidad <=')}
          ${rangeBlock(key, 'Medio', 'mid', c.mid.max, c.mid.w, c.mid.h, c.mid.img, 'Cantidad <=')}
          ${rangeBlock(key, 'Alto', 'high', null, c.high.w, c.high.h, c.high.img, 'Cantidad > medio')}
        </div>
      `;
      list.appendChild(card);
    }

    root.addEventListener('change', (ev) => {
      const input = ev.target as HTMLInputElement | null;
      if (!input || !input.name.endsWith('.enabled')) return;
      const card = input.closest('.arpg-coin-config__card') as HTMLElement | null;
      const body = card?.querySelector('.arpg-coin-config__body') as HTMLElement | null;
      const hint = card?.querySelector('.arpg-coin-config__toggle-hint') as HTMLElement | null;
      if (card) card.classList.toggle('is-enabled', input.checked);
      if (body) body.hidden = !input.checked;
      if (hint) hint.textContent = input.checked ? 'Configuración visible' : 'Activar para configurar';
    });

    root.addEventListener('click', async (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'reset') {
        ev.preventDefault();
        await (game as any).settings?.set?.(MODULE_ID, 'coinConfig', DEFAULT_COIN_CONFIG);
        this.render(true);
      }
      if (action === 'pick-image') {
        ev.preventDefault();
        const target = String(btn.dataset.target ?? '');
        const input = root.querySelector<HTMLInputElement>(`input[name="${cssEscape(target)}"]`);
        const previewId = String(btn.dataset.preview ?? '');
        const preview = previewId ? root.querySelector<HTMLImageElement>(`[data-preview-id="${cssEscape(previewId)}"]`) : null;
        const FilePicker = (foundry as any).applications?.apps?.FilePicker ?? (globalThis as any).FilePicker;
        if (!FilePicker || !input) return;
        const fp = new FilePicker({ type: 'image', current: input.value || 'icons/', callback: (path: string) => {
          input.value = path;
          if (preview) preview.src = path;
          // also update main icon in header when mainImg changes
          if (target.endsWith('.mainImg')) {
            const card = input.closest('.arpg-coin-config__card');
            const icon = card?.querySelector('.arpg-coin-config__icon') as HTMLImageElement | null;
            if (icon) icon.src = path;
          }
        }});
        fp.render(true);
      }
    });

    root.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const next: any = structuredClone(DEFAULT_COIN_CONFIG);
      for (const key of COIN_KEYS) {
        next[key].enabled = data.get(`${key}.enabled`) === 'on';
        next[key].name = DEFAULT_COIN_CONFIG[key].name;
        next[key].mainImg = str(data.get(`${key}.mainImg`), next[key].mainImg);
        next[key].stackMax = num(data.get(`${key}.stackMax`), next[key].stackMax);
        for (const tier of ['low', 'mid', 'high'] as const) {
          next[key][tier].img = str(data.get(`${key}.${tier}.img`), next[key].mainImg);
          next[key][tier].w = num(data.get(`${key}.${tier}.w`), next[key][tier].w);
          next[key][tier].h = num(data.get(`${key}.${tier}.h`), next[key][tier].h);
          if (tier !== 'high') next[key][tier].max = num(data.get(`${key}.${tier}.max`), next[key][tier].max);
        }
      }
      await (game as any).settings?.set?.(MODULE_ID, 'coinConfig', normalizeCoinConfig(next));
      ui.notifications?.info?.((game as any).i18n?.localize?.('ARPGINV.Coins.Saved') || 'Coin settings saved.');
      this.close();
    });

    return root;
  }

  _replaceHTML(result: HTMLElement, content: HTMLElement) {
    content.replaceChildren(result);
  }
}

function num(v: FormDataEntryValue | null, fallback: number): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : fallback;
}
function str(v: FormDataEntryValue | null, fallback: string): string {
  const s = String(v ?? '').trim();
  return s || fallback;
}
function escapeHtml(value: string): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function escapeAttr(value: string): string { return escapeHtml(value).replace(/"/g, '&quot;'); }
function cssEscape(value: string): string {
  try { return (globalThis as any).CSS?.escape?.(value) ?? value.replace(/[^a-zA-Z0-9_\-:.]/g, '\\$&'); }
  catch (_e) { return value; }
}

function rangeBlock(key: string, label: string, tier: 'low'|'mid'|'high', max: number | null, w: number, h: number, img: string, maxLabel: string) {
  const maxField = max === null
    ? `<div class="arpg-coin-config__maxnote">${escapeHtml(maxLabel)}</div>`
    : `<label class="arpg-coin-config__field arpg-coin-config__field--small"><span>${escapeHtml(maxLabel)}</span><input type="number" min="0" step="1" name="${key}.${tier}.max" value="${max}" /></label>`;
  return `
    <div class="arpg-coin-config__range">
      <div class="arpg-coin-config__range-title">${label}</div>
      <img class="arpg-coin-config__range-icon" data-preview-id="${key}-${tier}-preview" src="${escapeHtml(img)}" alt="" />
      <label class="arpg-coin-config__field arpg-coin-config__field--grow">
        <span>Icono</span>
        <div class="arpg-coin-config__imgrow">
          <input type="text" name="${key}.${tier}.img" value="${escapeAttr(img)}" />
          <button type="button" class="arpginv-btn" data-action="pick-image" data-target="${key}.${tier}.img" data-preview="${key}-${tier}-preview">Imagen</button>
        </div>
      </label>
      ${maxField}
      <label class="arpg-coin-config__field arpg-coin-config__field--small"><span>Tamaño (W x H)</span>
        <div class="arpg-coin-config__size">
          <input type="number" min="1" max="10" step="1" name="${key}.${tier}.w" value="${w}" />
          <span>x</span>
          <input type="number" min="1" max="10" step="1" name="${key}.${tier}.h" value="${h}" />
        </div>
      </label>
    </div>`;
}
