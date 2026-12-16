/* =========================================================
   views/form-parts.js — Peças de formulário partilhadas pelas folhas
   (Kilapes, Futuro): chips de conta, escolha única em chips e campo de data com atalhos.
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { escapeHtml, qs, qsa } from '../core/dom.js';
import { iconCamera } from '../core/icons.js';
import { localISO, todayISO } from '../core/format.js';
import { allTags, normTag, reconciledAccount } from '../core/finance-selectors.js';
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

/** Chips das contas, com "Nenhuma" (ou outro texto) à frente. */
export function accountChipsHtml(selectedId, noneLabel = 'Nenhuma') {
  return `<button type="button" class="chip${!selectedId ? ' active' : ''}" data-acc="">${noneLabel}</button>`
    + STATE.accounts.map((a) => `<button type="button" class="chip${a.id === selectedId ? ' active' : ''}" data-acc="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('');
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

/* ----------------------- Etiquetas ----------------------- */
/** Campo de etiquetas: as escolhidas (tocar tira), o que escreves e, por baixo, as que já existem e batem. */
export function tagFieldHtml() {
  return `
    <div class="field" data-tags>
      <label>Etiquetas <span class="opt">· juntam o que pertence ao mesmo, como uma viagem ou um casamento</span></label>
      <div class="tag-box">
        <span class="tag-box__list"></span>
        <input class="tag-box__in" type="text" maxlength="30" placeholder="Ex: viagem-lisboa" autocomplete="off" autocapitalize="off" enterkeyhint="done" aria-label="Nova etiqueta">
      </div>
      <div class="chip-group tag-sugs"></div>
    </div>`;
}

/** Liga o campo. Enter, vírgula ou sair do campo juntam a etiqueta escrita. Devolve { get() }. */
export function wireTags(root, initial = [], onChange = () => {}) {
  const tags = [...initial];
  const box = qs('[data-tags]', root);
  const list = qs('.tag-box__list', box);
  const input = qs('.tag-box__in', box);
  const sugs = qs('.tag-sugs', box);
  const known = allTags().map((g) => g.tag);
  const draw = () => {
    list.innerHTML = tags.map((t) => `<button type="button" class="tag-chip" data-del="${escapeHtml(t)}" aria-label="Tirar #${escapeHtml(t)}">#${escapeHtml(t)}<span aria-hidden="true">×</span></button>`).join('');
    const q = normTag(input.value);
    // Primeiro as que já existem (evita "viagem" e "viajem"); a nova só se ainda não existir.
    const hits = known.filter((t) => !tags.includes(t) && (!q || t.includes(q))).slice(0, q ? 4 : 6);
    const fresh = q && !known.includes(q) && !tags.includes(q) ? `<button type="button" class="chip tag-new" data-add="${escapeHtml(q)}">Criar #${escapeHtml(q)}</button>` : '';
    sugs.innerHTML = hits.map((t) => `<button type="button" class="chip" data-add="${escapeHtml(t)}">#${escapeHtml(t)}</button>`).join('') + fresh;
  };
  const add = (text) => {
    const t = normTag(text);
    if (t && !tags.includes(t) && tags.length < 6) tags.push(t);
    input.value = '';
    draw();
    onChange();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); if (input.value.trim()) add(input.value); }
    else if (e.key === 'Backspace' && !input.value && tags.length) { tags.pop(); draw(); onChange(); }
  });
  input.addEventListener('input', () => { if (input.value.includes(',')) add(input.value.split(',')[0]); else draw(); });
  input.addEventListener('blur', () => { if (input.value.trim()) add(input.value); });
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    tags.splice(tags.indexOf(b.dataset.del), 1);
    draw();
    onChange();
  });
  // pointerdown: escolhe antes do blur do campo juntar o texto a meio.
  sugs.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-add]')) e.preventDefault(); });
  sugs.addEventListener('click', (e) => { const b = e.target.closest('[data-add]'); if (b) add(b.dataset.add); });
  // A caixa inteira é o campo: tocar em qualquer sítio dela começa a escrever.
  input.parentElement.addEventListener('click', (e) => { if (!e.target.closest('button')) input.focus(); });
  draw();
  return { get: () => [...tags] };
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
