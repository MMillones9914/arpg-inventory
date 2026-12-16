import { COIN_KEYS, DEFAULT_COIN_CONFIG, normalizeCoinConfig, type CoinConfigMap, type CoinKey } from '../data/coins';
import { MODULE_ID } from '../constants';

export class CoinConfigApp extends (foundry as any).applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 'arpg-inventory-coin-config',
    classes: ['arpg-inventory', 'arpg-coin-config'],
    window: { title: 'ARPG Inventory - Coins', resizable: false },
    position: { width: 760, height: 'auto' as any }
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
      <p class="arpg-coin-config__hint">Configura imagen y tamaño por rangos de cantidad. Los tamaños usan celdas del inventario (WxH). Si una moneda no cabe al subir de rango/cantidad, el cambio de moneda se bloquea.</p>
      <div class="arpg-coin-config__table-wrap">
        <table class="arpg-coin-config__table">
          <thead>
            <tr>
              <th>Moneda</th><th>Activa</th><th>Imagen</th>
              <th>Poco (≤)</th><th>Tamaño</th>
              <th>Medio (≤)</th><th>Tamaño</th>
              <th>Alto (&gt; medio)</th><th>Tamaño</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
      <footer class="arpg-coin-config__footer">
        <button type="button" data-action="reset" class="arpginv-btn">Restablecer</button>
        <button type="submit" class="arpginv-btn arpginv-btn--primary">Guardar</button>
      </footer>
    `;
    const tbody = root.querySelector('tbody')!;
    for (const key of COIN_KEYS) {
      const c = cfg[key];
      const tr = document.createElement('tr');
      tr.dataset.key = key;
      tr.innerHTML = `
        <td class="arpg-coin-config__name">
          <img class="arpg-coin-config__icon" src="${escapeHtml(c.img)}" alt="" />
          <div><div class="arpg-coin-config__label">${escapeHtml(c.name)}</div><div class="arpg-coin-config__key">${key.toUpperCase()}</div></div>
        </td>
        <td><input type="checkbox" name="${key}.enabled" ${c.enabled ? 'checked' : ''} /></td>
        <td>
          <div class="arpg-coin-config__imgrow">
            <input type="text" name="${key}.img" value="${escapeAttr(c.img)}" placeholder="icons/..." />
            <button type="button" class="arpginv-btn" data-action="pick-image" data-key="${key}" title="Elegir imagen"><i class="fa-solid fa-file-image"></i></button>
          </div>
        </td>
        ${rangeCells(key, 'low', c.low.max, c.low.w, c.low.h)}
        ${rangeCells(key, 'mid', c.mid.max, c.mid.w, c.mid.h)}
        <td class="arpg-coin-config__auto">&gt; medio</td>
        <td>${sizeInputs(key, 'high', c.high.w, c.high.h)}</td>
      `;
      tbody.appendChild(tr);
    }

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
        const key = btn.dataset.key as CoinKey;
        const input = root.querySelector<HTMLInputElement>(`input[name="${key}.img"]`);
        const FilePicker = (foundry as any).applications?.apps?.FilePicker ?? (globalThis as any).FilePicker;
        if (!FilePicker || !input) return;
        const fp = new FilePicker({ type: 'image', current: input.value || 'icons/', callback: (path: string) => { input.value = path; const img = btn.closest('tr')?.querySelector('img'); if (img) (img as HTMLImageElement).src = path; } });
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
        next[key].img = String(data.get(`${key}.img`) ?? next[key].img).trim() || next[key].img;
        next[key].name = DEFAULT_COIN_CONFIG[key].name;
        next[key].low.max = num(data.get(`${key}.low.max`), next[key].low.max);
        next[key].low.w = num(data.get(`${key}.low.w`), next[key].low.w);
        next[key].low.h = num(data.get(`${key}.low.h`), next[key].low.h);
        next[key].mid.max = num(data.get(`${key}.mid.max`), next[key].mid.max);
        next[key].mid.w = num(data.get(`${key}.mid.w`), next[key].mid.w);
        next[key].mid.h = num(data.get(`${key}.mid.h`), next[key].mid.h);
        next[key].high.w = num(data.get(`${key}.high.w`), next[key].high.w);
        next[key].high.h = num(data.get(`${key}.high.h`), next[key].high.h);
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

function escapeHtml(value: string): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function escapeAttr(value: string): string { return escapeHtml(value).replace(/"/g, '&quot;'); }

function rangeCells(key: string, tier: 'low'|'mid', max: number, w: number, h: number) {
  return `<td><input type="number" min="0" step="1" name="${key}.${tier}.max" value="${max}" class="arpg-coin-config__num" /></td><td>${sizeInputs(key, tier, w, h)}</td>`;
}
function sizeInputs(key: string, tier: 'low'|'mid'|'high', w: number, h: number) {
  return `<div class="arpg-coin-config__size"><input type="number" min="1" max="10" step="1" name="${key}.${tier}.w" value="${w}" class="arpg-coin-config__num" /><span>x</span><input type="number" min="1" max="10" step="1" name="${key}.${tier}.h" value="${h}" class="arpg-coin-config__num" /></div>`;
}
