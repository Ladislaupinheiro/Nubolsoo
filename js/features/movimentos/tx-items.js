/* =========================================================
   features/movimentos/tx-items.js — O que compraste: cada produto com nome, quantidade (opcional) e valor. O valor do movimento é a soma.
   ========================================================= */

import { SHOP_CAT, SUPPORT_CAT } from '../../core/constants.js';
import { formatNum } from '../../core/format.js';
import { r2 } from '../../core/num.js';
import { itemsTotal, knownProducts, productKey } from '../../core/products.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { iconPlus } from '../../shared/icons.js';
import { plural } from '../../shared/text.js';

export const itemsHtml = () => `
      <div class="field mv-items hidden" id="txItemsF">
        <label>O que compraste? <span class="opt">· o total é a soma</span></label>
        <div class="it-list" id="txItems"></div>
        <div class="mv-items__acts">
          <button type="button" class="mv-add" id="txItemAdd">${iconPlus}Produto</button>
          <div class="mv-quick" id="txItemQuick"></div>
        </div>
        <datalist id="txProdList">${knownProducts('', 60).map((p) => `<option value="${escapeHtml(p.name)}"></option>`).join('')}</datalist>
      </div>
      <button type="button" class="mv-link hidden" id="txItemsOpen">${iconPlus}Vários produtos nesta compra</button>`;

/** `items0`: os produtos já escolhidos; `catName()`: a categoria de agora (em Alimentação aparecem logo; nas outras, a pedido). */
export function wireItems(form, items0, catName) {
  const itemsF = qs('#txItemsF', form);
  const itemList = qs('#txItems', form);
  const amountBox = qs('.amount-field', form);
  let itemsOpen = items0.length > 0;
  const itemsShown = () => !!itemsF && !itemsF.classList.contains('hidden');
  const rowHtml = (it) => `
    <div class="it-row">
      <input class="input it-name" type="text" placeholder="Produto" list="txProdList" value="${escapeHtml(it.name || '')}" maxlength="40" autocomplete="off" aria-label="Produto">
      <input class="input it-qty" type="number" inputmode="decimal" min="0" step="any" placeholder="Qtd" value="${it.qty || ''}" aria-label="Quantidade (opcional)">
      <input class="input it-amt" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Valor" value="${it.amount || ''}" aria-label="Valor do produto">
      <button type="button" class="icon-btn it-del" aria-label="Tirar este produto">×</button>
    </div>`;
  const readItems = () => (itemList ? qsa('.it-row', itemList).map((r) => ({ name: qs('.it-name', r).value.trim(), qty: parseFloat(qs('.it-qty', r).value) || null, amount: parseFloat(qs('.it-amt', r).value) || 0 })).filter((i) => i.name || i.amount > 0) : []);
  function syncItems() {
    if (!itemList) return;
    const valued = itemsShown() ? readItems().filter((i) => i.amount > 0) : [];
    const summed = valued.length > 0;
    if (summed) { form.amount.value = itemsTotal(valued); form.amount.dispatchEvent(new Event('input')); }
    form.amount.readOnly = summed;
    amountBox.classList.toggle('is-sum', summed);
    const n = qs('#txAmtSum', form);
    n.textContent = summed ? `A soma de ${plural(valued.length, 'produto', 'produtos')}` : '';
    n.classList.toggle('hidden', !summed);
  }
  const findProduct = (key) => knownProducts(catName(), 200).find((p) => p.key === key) || knownProducts('', 400).find((p) => p.key === key);
  function addItem(it = {}, focus = false) {
    const r = el(rowHtml(it));
    if (it.unit) r.dataset.unit = it.unit;
    if (it.amount && !it.unit) r.dataset.typed = '1';
    itemList.appendChild(r);
    const nm = qs('.it-name', r), q = qs('.it-qty', r), a = qs('.it-amt', r);
    // Um produto que já compraste: o preço de uma unidade da última vez (vezes a quantidade), até mudares o valor.
    nm.addEventListener('change', () => {
      const k = findProduct(productKey(nm.value));
      if (k && !a.value) { r.dataset.unit = k.unit; a.value = r2(k.unit * (parseFloat(q.value) || 1)); }
      syncItems();
      drawQuick();
    });
    nm.addEventListener('input', syncItems);
    q.addEventListener('input', () => { if (r.dataset.unit && !r.dataset.typed) a.value = r2(Number(r.dataset.unit) * (parseFloat(q.value) || 1)); syncItems(); });
    a.addEventListener('input', () => { r.dataset.typed = '1'; syncItems(); });
    qs('.it-del', r).addEventListener('click', () => { r.remove(); syncItems(); drawQuick(); });
    syncItems();
    if (focus) nm.focus();
  }
  function drawQuick() {
    const box = qs('#txItemQuick', form);
    if (!box) return;
    const have = new Set(readItems().map((i) => productKey(i.name)));
    const list = knownProducts(catName(), 10).filter((p) => !have.has(p.key)).slice(0, 6);
    box.innerHTML = list.map((p) => `<button type="button" class="chip mv-qchip" data-prod="${escapeHtml(p.key)}">${escapeHtml(p.name)}<span class="chip__meta">· ${formatNum(p.unit)}</span></button>`).join('');
    box.classList.toggle('hidden', !list.length);
  }
  function drawItems() {
    if (!itemsF) return;
    const cat = catName();
    const show = cat !== SUPPORT_CAT && (itemsOpen || cat === SHOP_CAT);
    itemsF.classList.toggle('hidden', !show);
    qs('#txItemsOpen', form).classList.toggle('hidden', show || cat === SUPPORT_CAT);
    if (show) drawQuick();
    syncItems();
  }
  if (itemList) {
    items0.forEach((it) => addItem(it));
    qs('#txItemAdd', form).addEventListener('click', () => { itemsOpen = true; addItem({}, true); });
    qs('#txItemsOpen', form).addEventListener('click', () => {
      itemsOpen = true;
      drawItems();
      if (!qsa('.it-row', itemList).length) addItem({}, true);
    });
    qs('#txItemQuick', form).addEventListener('click', (e) => {
      const b = e.target.closest('[data-prod]');
      const k = b && findProduct(b.dataset.prod);
      if (!k) return;
      itemsOpen = true;
      addItem({ name: k.name, amount: k.unit, unit: k.unit });
      drawQuick();
    });
  }

  /** Troca os produtos todos (os de um habitual). */
  const fill = (list) => {
    if (!itemList) return;
    qsa('.it-row', itemList).forEach((r) => r.remove());
    itemsOpen = true;
    drawItems();
    list.forEach((it) => addItem(it));
    drawQuick();
  };
  return { draw: drawItems, read: readItems, chosen: () => (itemsShown() ? readItems() : []), fill };
}
