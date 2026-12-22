/* =========================================================
   features/movimentos/filters.js — A folha de filtros.
   ========================================================= */

import { catList, catSubs } from '../../core/categories.js';
import { todayISO } from '../../core/dates.js';
import { kzShort } from '../../core/format.js';
import { ENTRY_TYPES, ledger, matchFilter, periodRange, subKey } from '../../core/ledger.js';
import { emptyFilter, STATE, UI } from '../../core/state.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { catOrder, limitChips } from '../../shared/form-parts.js';
import { accountDotHtml } from '../../shared/marks.js';
import { render } from '../../shared/navigate.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { plural } from '../../shared/text.js';
import { catDotHtml, subIconHtml } from '../../shared/widgets.js';
import { monthHead } from './entries.js';
import { totalsSoFar } from './list.js';

const PERIODS = [['month', null], ['3m', 'Últimos 3 meses'], ['year', 'Este ano'], ['custom', 'Escolher datas']];
export function openFilterSheet() {
  const d = { ...UI.txFilter, types: [...UI.txFilter.types], cats: [...UI.txFilter.cats], subs: [...(UI.txFilter.subs || [])] };
  let acc = UI.txAccount || '';
  const multi = STATE.accounts.length > 1;
  const today = todayISO();
  // Categorias de despesa e de receita, sem repetir nomes ("Outros" existe nas duas).
  const seen = new Set();
  const cats = [...catList('expense'), ...catList('income')].filter((c) => !seen.has(c.name) && seen.add(c.name));
  const types = Object.entries(ENTRY_TYPES).filter(([k]) => k !== 'transfer' || multi);
  const toggle = (on) => `${on ? ' active' : ''}" aria-pressed="${on}`;
  const body = el(`
    <div class="stack mv-fs">
      <div class="field">
        <label>Período</label>
        <div class="chip-group" id="fsPeriod">${PERIODS.map(([k, l]) => `<button type="button" class="chip${toggle(d.period === k)}" data-p="${k}">${l || monthHead(UI.txMonth)}</button>`).join('')}</div>
        <div class="mv-fs__dates${d.period === 'custom' ? '' : ' hidden'}" id="fsDates">
          <input class="input" type="date" name="from" value="${d.from || `${today.slice(0, 7)}-01`}" aria-label="De">
          <span>a</span>
          <input class="input" type="date" name="to" value="${d.to || today}" aria-label="Até">
        </div>
      </div>
      <div class="field"><label>Tipo</label>
        <div class="chip-group" id="fsTypes">${types.map(([k, l]) => `<button type="button" class="chip${toggle(d.types.includes(k))}" data-t="${k}">${l}</button>`).join('')}</div>
      </div>
      <div class="field"><label>Categoria <span class="opt" id="fsCatN"></span></label>
        <div class="chip-group mv-cats" id="fsCats">${catOrder(cats, null, d.cats).map((c) => `<button type="button" class="chip${toggle(d.cats.includes(c.name))}" data-c="${escapeHtml(c.name)}">${catDotHtml(c.name, c.type)}${escapeHtml(c.name)}</button>`).join('')}</div>
        <div class="stack mv-fs__subs" id="fsSubs"></div>
      </div>

      ${multi ? `<div class="field"><label>Conta</label>
        <div class="chip-group" id="fsAcc"><button type="button" class="chip${toggle(!acc)}" data-a="">Todas</button>${STATE.accounts.map((a) => `<button type="button" class="chip${toggle(acc === a.id)}" data-a="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('')}</div>
      </div>` : ''}
      <div class="mv-fs__vals">
        <div class="field"><label for="fsMin">Mais de</label><span class="mv-fs__val"><i aria-hidden="true">Kz</i><input id="fsMin" type="number" inputmode="decimal" min="0" name="min" value="${d.min || ''}" aria-label="Valor mínimo, em kwanzas"></span></div>
        <div class="field"><label for="fsMax">Menos de</label><span class="mv-fs__val"><i aria-hidden="true">Kz</i><input id="fsMax" type="number" inputmode="decimal" min="0" name="max" value="${d.max || ''}" aria-label="Valor máximo, em kwanzas"></span></div>
      </div>
      <p class="sr-only" id="fsCount" aria-live="polite"></p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-accent btn-block" id="fsApply">Ver</button>
        <button type="button" class="btn btn-block mv-fs__clear" id="fsClear">Limpar filtros</button>
      </div>
    </div>`);
  limitChips(qs('#fsTypes', body));
  limitChips(qs('#fsCats', body));

  const field = (n) => qs(`[name="${n}"]`, body);
  const press = (b, on) => { b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); };
  const update = () => {
    d.from = field('from').value; d.to = field('to').value;
    d.min = parseFloat(field('min').value) || 0; d.max = parseFloat(field('max').value) || 0;
    const r = periodRange(d, UI.txMonth);
    const list = (acc ? ledger(acc) : ledger()).filter((e) => e.date >= r.from && e.date <= r.to && matchFilter(e, d));
    const t = totalsSoFar(list);
    const what = `${plural(list.length, 'movimento', 'movimentos')}${t.out ? ` · saiu ${kzShort(t.out)}` : ''}`;
    qs('#fsCount', body).textContent = what;
    qs('#fsApply', body).textContent = list.length ? `Ver ${what}` : 'Nenhum movimento';
    qs('#fsCatN', body).textContent = d.cats.length ? `· ${plural(d.cats.length, 'escolhida', 'escolhidas')}` : '';
  };
  qsa('#fsPeriod .chip', body).forEach((b) => b.addEventListener('click', () => {
    d.period = b.dataset.p;
    qsa('#fsPeriod .chip', body).forEach((x) => press(x, x === b));
    qs('#fsDates', body).classList.toggle('hidden', d.period !== 'custom');
    update();
  }));
  const multiPick = (sel, key, list) => qsa(sel, body).forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset[key];
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1); else list.push(v);
    press(b, i < 0);
    update();
  }));
  // Subcategorias das categorias escolhidas (com "Sem subcategoria"); tirar a categoria tira as suas.
  const drawSubs = () => {
    const html = d.cats.map((name) => {
      const c = cats.find((x) => x.name === name);
      const subs = c ? catSubs(c.name, c.type) : [];
      if (!subs.length) return '';
      const chip = (s, l) => `<button type="button" class="chip chip--sub${toggle(d.subs.includes(subKey(name, s)))}" data-s="${escapeHtml(subKey(name, s))}">${s ? subIconHtml(name, c.type, s) : ''}${escapeHtml(l)}</button>`;
      return `<div><p class="mv-fs__subh">${escapeHtml(name)}</p><div class="chip-group">${subs.map((s) => chip(s, s)).join('')}${chip('', 'Sem subcategoria')}</div></div>`;
    }).join('');
    qs('#fsSubs', body).innerHTML = html;
  };
  qs('#fsSubs', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    const i = d.subs.indexOf(b.dataset.s);
    if (i >= 0) d.subs.splice(i, 1); else d.subs.push(b.dataset.s);
    press(b, i < 0);
    update();
  });
  multiPick('#fsTypes .chip', 't', d.types);

  qsa('#fsCats .chip', body).forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.c;
    const i = d.cats.indexOf(v);
    if (i >= 0) { d.cats.splice(i, 1); d.subs = d.subs.filter((k) => !k.startsWith(v + '›')); } else d.cats.push(v);
    press(b, i < 0);
    drawSubs();
    update();
  }));
  drawSubs();
  qsa('#fsAcc .chip', body).forEach((b) => b.addEventListener('click', () => {
    acc = b.dataset.a;
    qsa('#fsAcc .chip', body).forEach((x) => press(x, x === b));
    update();
  }));
  ['from', 'to', 'min', 'max'].forEach((n) => field(n).addEventListener('input', update));
  qs('#fsApply', body).addEventListener('click', () => {
    update();
    UI.txFilter = d;
    UI.txAccount = acc || null;
    UI.txLimit = 80;
    closeSheet();
    render();
  });
  qs('#fsClear', body).addEventListener('click', () => {
    UI.txFilter = emptyFilter();
    UI.txLimit = 80;
    closeSheet();
    render();
  });
  openSheet('Filtros', body);
  update();
}
