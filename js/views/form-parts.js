/* =========================================================
   views/form-parts.js — Peças de formulário partilhadas pelas folhas
   (Kilapes, Futuro): chips de conta, escolha única em chips e campo de data com atalhos.
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { iconCamera, iconMoreDots } from '../core/icons.js';
import { localISO, todayISO } from '../core/format.js';
import { dailyAccounts, reconciledAccount } from '../core/finance-selectors.js';
import { STATE } from '../core/state.js';
import { askConfirm } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { avatarHtml, fileToResizedDataUrl } from '../ui/widgets.js';
import { accountDotHtml } from './accounts.js';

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

/** Foto de perfil: toca-se no próprio avatar para escolher (sem botão). "Remover foto" só aparece havendo foto. */
export function photoPickerHtml(photo, name) {
  return `
    <div class="photo-picker">
      <button type="button" class="photo-picker__avatar" data-photo-pick aria-label="${photo ? 'Trocar foto' : 'Adicionar foto'}">
        <span data-photo-view>${avatarHtml(photo, name, 'avatar--lg')}</span>
        <span class="photo-picker__badge">${iconCamera}</span>
      </button>
      <button type="button" class="photo-picker__remove${photo ? '' : ' hidden'}" data-photo-remove>Remover foto</button>
      <input type="file" accept="image/*" class="hidden" data-photo-input>
    </div>`;
}

/** Liga o seletor de foto; devolve { get(), refresh() } (o refresh actualiza a letra inicial ao escrever o nome). */
export function wirePhoto(root, initial, getName) {
  let photo = initial || null;
  const view = qs('[data-photo-view]', root);
  const pick = qs('[data-photo-pick]', root);
  const del = qs('[data-photo-remove]', root);
  const input = qs('[data-photo-input]', root);
  const refresh = () => {
    view.innerHTML = avatarHtml(photo, getName(), 'avatar--lg');
    del.classList.toggle('hidden', !photo);
    pick.setAttribute('aria-label', photo ? 'Trocar foto' : 'Adicionar foto');
  };
  pick.addEventListener('click', () => input.click());
  input.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { photo = await fileToResizedDataUrl(file); refresh(); } catch (err) { showToast('Não foi possível usar essa imagem', 'warn'); }
  });
  del.addEventListener('click', () => { photo = null; refresh(); });
  return { get: () => photo, refresh };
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
  const yesterday = localISO(new Date(Date.now() - 864e5));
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

/* ----------------------- Saldos conferidos ----------------------- */
const dayMonth = (iso) => `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;

/**
 * Antes de mexer no dinheiro de dias já conferidos: `moves` = [{ accountId, date, fresh }] (o antes e o depois do movimento;
 * `fresh`: é um movimento novo). Sem contas conferidas nesses dias, segue. Senão pergunta; se continuares, essas contas
 * deixam de estar conferidas (o saldo conferido deixa de bater). Devolve as gravações a juntar às do movimento
 * (DB.batch), para ficar tudo ou nada; cancelar devolve null.
 */
export async function confirmReconciled(moves) {
  const hit = reconciledHits(moves);
  if (!hit.length) return [];
  const ok = await askConfirm(`O saldo de ${hitNames(hit)} foi conferido${hitWhen(hit)}.`, 'Continuar', false,
    'Isto muda um dia que já conferiste, e o saldo conferido deixa de bater. Se continuares, a conta deixa de estar conferida; podes conferir outra vez a seguir.');
  return ok ? uncheckOps(hit) : null;
}

/** As contas conferidas em algum dos `moves` (sem repetir). O que gastas hoje depois de conferires hoje é normal: não conta. */
export function reconciledHits(moves) {
  const hit = [], today = todayISO();
  moves.forEach((m) => {
    if (m.fresh && m.date === today) return;
    const a = reconciledAccount(m.accountId, m.date);
    if (a && !hit.includes(a)) hit.push(a);
  });
  return hit;
}
const hitNames = (hit) => hit.map((a) => `<b>${escapeHtml(a.name)}</b>`).join(' e ');
const hitWhen = (hit) => (hit.length === 1 ? ` a ${dayMonth(hit[0].checkedAt)}` : '');
/** Frase para juntar a outra confirmação (ex.: eliminar), quando mexe em dias conferidos. */
export const reconciledNote = (hit) => (hit.length ? ` O saldo de ${hitNames(hit)} foi conferido${hitWhen(hit)} e deixa de bater: a conta deixa de estar conferida.` : '');
/** As gravações que tiram o "conferido" a essas contas. */
export const uncheckOps = (hit) => hit.map((a) => { const rest = { ...a }; delete rest.checkedAt; return ['put', 'accounts', rest]; });

/** A gravação que cria a categoria (do tipo certo), se ainda não existir. */
export const catOps = (name, type, look = { color: 'c0' }) => (STATE.categories.some((c) => c.type === type && c.name === name) ? []
  : [['put', 'categories', { id: DB.uid(), name, type, ...look }]]);

/** As categorias para escolher, mais a do próprio registo quando ela já foi apagada: editar não a troca por outra. */
export const withOwnCat = (cats, name, type) => (!name || cats.some((c) => c.name === name) ? cats : [{ name, type, gone: true }, ...cats]);

/* ----------------------- ⋮ Mais opções (no topo de uma folha) ----------------------- */
/** O botão ⋮ para `openSheet(…, { head })`. As ações raras (repetir, apagar) ficam lá, nunca à vista no corpo. */
export const moreHeadHtml = (label = 'Mais opções') =>
  `<button type="button" class="sheet__more" aria-label="${label}" aria-haspopup="true" aria-expanded="false">${iconMoreDots}</button>`;

/** Uma linha do menu ⋮: `attrs` traz o data-action (tratado em actions.js, como em qualquer outro botão). */
export const moreItemHtml = (icon, label, attrs) => `<button type="button" class="more-menu__item" ${attrs}>${icon}<span>${label}</span></button>`;

/**
 * Liga o ⋮ da folha aberta: um toque abre um pequeno menu por baixo dele; tocar fora (ou outra vez no ⋮) fecha.
 * Corre logo depois de openSheet().
 */
export function wireMoreMenu(itemsHtml) {
  const btn = qs('#sheetOverlay .sheet__more');
  if (!btn) return;
  const sheet = btn.closest('.sheet');
  let menu = null;
  const close = () => {
    if (!menu) return;
    menu.remove();
    menu = null;
    btn.setAttribute('aria-expanded', 'false');
  };
  btn.addEventListener('click', () => {
    if (menu) { close(); return; }
    menu = el(`<div class="more-menu mv-pop" role="group" aria-label="Mais opções">${itemsHtml}</div>`);
    btn.closest('.sheet__grab').appendChild(menu);
    btn.setAttribute('aria-expanded', 'true');
    const first = qs('button', menu);
    if (first) first.focus({ preventScroll: true });
  });
  sheet.addEventListener('click', (e) => { if (menu && !e.target.closest('.mv-pop, .sheet__more')) close(); });
  sheet.addEventListener('keydown', (e) => { if (menu && e.key === 'Escape') { e.stopPropagation(); close(); btn.focus(); } }, true);
}

/** "Mais detalhes": uma linha que abre, com o que já está escolhido lá dentro à direita ("hoje · sem nota"). */
export const detailsHtml = (sumId, sum, inner, label = 'Mais detalhes') => `
  <details class="mv-det">
    <summary><span class="mv-det__l">${label}</span><span class="mv-det__s" id="${sumId}">${sum}</span><svg class="mv-det__c" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
    <div class="stack">${inner}</div>
  </details>`;
