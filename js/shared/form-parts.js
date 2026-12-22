/* =========================================================
   shared/form-parts.js — Peças de formulário partilhadas pelas folhas
   (Kilapes, Futuro): chips de conta, escolha única em chips e campo de data com atalhos.
   ========================================================= */

import { dailyAccounts } from '../core/balances.js';
import { addDays, todayISO } from '../core/dates.js';
import { STATE } from '../core/state.js';
import { escapeHtml, qsa } from './dom.js';
import { accountDotHtml } from './marks.js';

/** As categorias pela probabilidade: as escolhidas primeiro, depois as que mais usas (no empate, a ordem de sempre). */
export function catOrder(cats, type, chosen = []) {
  const n = {};
  STATE.transactions.forEach((t) => { if (!type || t.type === type) n[t.category] = (n[t.category] || 0) + 1; });
  const on = (c) => (chosen.includes(c.name) ? 1 : 0);
  return cats.slice().sort((a, b) => on(b) - on(a) || (n[b.name] || 0) - (n[a.name] || 0));
}

/**
 * No máximo 5 escolhas à vista num grupo de chips (as ativas ficam sempre): o resto esconde-se atrás de
 * um último chip ("Outra…", "Mais 2…") que, tocado, mostra todas.
 */
export function limitChips(group, label = (n) => `Mais ${n}…`, shown = 5) {
  if (!group) return;
  const chips = [...group.children].filter((c) => c.matches('.chip'));
  const room = Math.max(0, shown - chips.filter((c) => c.classList.contains('active')).length);
  let k = 0;
  const hide = chips.filter((c) => !c.classList.contains('active') && ++k > room);
  if (hide.length < 2) return;
  hide.forEach((c) => c.classList.add('hidden'));
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'chip chip--more';
  more.textContent = typeof label === 'function' ? label(hide.length) : label;
  more.addEventListener('click', () => { hide.forEach((c) => c.classList.remove('hidden')); more.remove(); });
  group.appendChild(more);
}

/** Chips das contas do dia a dia (a escolhida fica sempre), com "Nenhuma" (ou outro texto) à frente. */
export function accountChipsHtml(selectedId, noneLabel = 'Nenhuma') {
  return `<button type="button" class="chip${!selectedId ? ' active' : ''}" data-acc="">${noneLabel}</button>`
    + dailyAccounts(selectedId).map((a) => `<button type="button" class="chip${a.id === selectedId ? ' active' : ''}" data-acc="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('');
}

/** Escolha única num grupo de chips; devolve uma função que lê o valor ativo. */
export function singleChoice(root, selector, attr, onPick) {
  const chips = qsa(selector, root);
  chips.forEach((c) => c.addEventListener('click', () => {
    chips.forEach((x) => x.classList.toggle('active', x === c));
    if (onPick) onPick(c.dataset[attr]);
  }));
  return () => { const a = chips.find((c) => c.classList.contains('active')); return a ? a.dataset[attr] : ''; };
}

/** Campo "Data" com atalhos Hoje / Ontem (o input chama-se `date`). `extra`: outros atalhos à frente, [[dia, texto]]. */
export function dateFieldHtml(value, extra = []) {
  const yesterday = addDays(todayISO(), -1);
  return `
    <div class="field">
      <label>Data</label>
      <div class="chip-group">
        ${extra.map(([iso, label]) => `<button type="button" class="chip" data-quickdate="${iso}">${label}</button>`).join('')}
        <button type="button" class="chip" data-quickdate="${todayISO()}">Hoje</button>
        <button type="button" class="chip" data-quickdate="${yesterday}">Ontem</button>
      </div>
      <input class="input" type="date" name="date" value="${value}" max="${todayISO()}" required>
    </div>`;
}

export function wireDate(form) {
  const sync = () => qsa('[data-quickdate]', form).forEach((c) => c.classList.toggle('active', c.dataset.quickdate === form.date.value));
  let last = form.date.value;
  qsa('[data-quickdate]', form).forEach((c) => c.addEventListener('click', () => { form.date.value = last = c.dataset.quickdate; sync(); }));
  form.date.addEventListener('input', sync);
  // "Repor" no calendário do iPhone deixa o campo vazio: volta a última data escolhida, nunca a de hoje às escondidas.
  form.date.addEventListener('change', () => {
    if (form.date.value) { last = form.date.value; return; }
    form.date.value = last;
    form.date.dispatchEvent(new Event('input', { bubbles: true }));
  });
  sync();
}

/** Bloco recolhível "Data e nota" (ou outro título). */
export function moreFieldsHtml(summary, inner) {
  return `<details class="kp-more"><summary>${summary}</summary><div class="stack">${inner}</div></details>`;
}

export function noteFieldHtml(value = '', placeholder = '') {
  return `<div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" value="${escapeHtml(value)}" placeholder="${placeholder}"></div>`;
}

/** "Mais detalhes": uma linha que abre, com o que já está escolhido lá dentro à direita ("hoje · sem nota"). */
export const detailsHtml = (sumId, sum, inner, label = 'Mais detalhes') => `
  <details class="mv-det">
    <summary><span class="mv-det__l">${label}</span><span class="mv-det__s" id="${sumId}">${sum}</span><svg class="mv-det__c" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
    <div class="stack">${inner}</div>
  </details>`;
