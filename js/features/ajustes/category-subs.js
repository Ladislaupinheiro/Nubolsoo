/* =========================================================
   features/ajustes/category-subs.js — As subcategorias, na folha da categoria: tocar numa muda o nome ou tira-a; "+ Nova" junta.
   Só se gravam com a categoria.
   ========================================================= */

import { STATE } from '../../core/state.js';
import { escapeHtml, qs } from '../../shared/dom.js';
import { askConfirm } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';

export const subsHtml = () => `
      <div class="field">
        <label id="catSubsL">Dentro dela <span class="opt">· opcional</span></label>
        <div class="chip-group" id="catSubs" role="group" aria-labelledby="catSubsL"></div>
        <div class="an-subedit" id="catSubEdit" hidden>
          <input class="input" type="text" name="subName" maxlength="24" placeholder="Ex: Supermercado" autocomplete="off" enterkeyhint="done" aria-label="Nome da subcategoria">
          <button type="button" class="btn btn-sm" id="catSubOk">Feito</button>
          <button type="button" class="btn btn-sm btn-ghost" id="catSubDel">Tirar</button>
        </div>
        <span id="catSubNote">Toca numa para mudar o nome ou tirá-la.</span>
      </div>`;

/** Quantos movimentos usam esta subcategoria. */
const subUse = (cat, type, sub) => STATE.transactions.filter((t) => t.type === type && t.category === cat && t.sub === sub).length;

/** `existing`: a categoria que se está a editar (null numa nova). */
export function wireSubs(form, existing, type) {
  // `orig` = o nome guardado (para renomear nos movimentos).
  const rows = (existing && existing.type === type ? existing.subs || [] : []).map((n) => ({ orig: n, name: n }));
  const removed = [];
  const subsBox = qs('#catSubs', form);
  const edit = qs('#catSubEdit', form);
  const note = qs('#catSubNote', form);
  let editing = null; // índice, 'new' ou null
  const drawSubs = () => {
    subsBox.innerHTML = rows.map((r, i) => `<button type="button" class="chip${editing === i ? ' active' : ''}" data-edit="${i}">${escapeHtml(r.name)}</button>`).join('')
      + `<button type="button" class="chip${editing === 'new' ? ' active' : ''}" data-edit="new">+ Nova</button>`;
    edit.hidden = editing === null;
    qs('#catSubDel', form).hidden = editing === 'new';
    const r = typeof editing === 'number' ? rows[editing] : null;
    const n = r && r.orig && existing ? subUse(existing.name, type, r.orig) : 0;
    note.textContent = editing === 'new' ? 'Ex: em Alimentação, Supermercado ou Praça.'
      : r ? (n ? `${n === 1 ? '1 movimento usa' : `${n} movimentos usam`} esta subcategoria.` : 'Nenhum movimento a usa ainda.')
      : rows.length ? 'Toca numa para mudar o nome ou tirá-la.' : 'Sem subcategorias: os movimentos ficam só na categoria.';
  };
  drawSubs();
  const openEdit = (k) => {
    editing = k;
    form.subName.value = typeof k === 'number' ? rows[k].name : '';
    drawSubs();
    form.subName.focus();
  };
  const commit = () => {
    const name = form.subName.value.trim();
    if (editing === null) return true;
    if (!name) { if (editing === 'new') { editing = null; drawSubs(); return true; } showToast('Dá um nome à subcategoria (ou tira-a)', 'warn'); return false; }
    if (rows.some((r, i) => i !== editing && r.name.trim().toLowerCase() === name.toLowerCase())) { showToast('Já existe essa subcategoria', 'warn'); return false; }
    if (editing === 'new') rows.push({ orig: null, name }); else rows[editing].name = name;
    editing = null;
    drawSubs();
    return true;
  };
  subsBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit]');
    if (!b) return;
    if (editing !== null && !commit()) return;
    openEdit(b.dataset.edit === 'new' ? 'new' : Number(b.dataset.edit));
  });
  qs('#catSubOk', form).addEventListener('click', commit);
  form.subName.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
  qs('#catSubDel', form).addEventListener('click', async () => {
    if (typeof editing !== 'number') return;
    const r = rows[editing];
    const n = r.orig && existing ? subUse(existing.name, type, r.orig) : 0;
    if (n && !(await askConfirm(`Tirar “${escapeHtml(r.orig)}”?`, 'Tirar', true, `${n === 1 ? 'O movimento fica' : `Os ${n} movimentos ficam`} só em ${escapeHtml(existing.name)}, sem subcategoria.`))) return;
    if (r.orig) removed.push(r.orig);
    rows.splice(editing, 1);
    editing = null;
    drawSubs();
  });

  /**
   * O que gravar: { names, changes }, em que `changes` diz o que muda nos movimentos: { nomeAntigo: nomeNovo } das renomeadas
   * e { nome: null } das tiradas. null se falta acertar alguma coisa (já com o aviso à vista).
   */
  const read = () => {
    if (!commit()) return null;
    const subs = rows.map((r) => ({ ...r, name: r.name.trim() }));
    if (new Set(subs.map((r) => r.name.toLowerCase())).size !== subs.length) { showToast('Há subcategorias repetidas', 'warn'); return null; }
    const changes = {};
    subs.forEach((r) => { if (r.orig && r.orig !== r.name) changes[r.orig] = r.name; });
    removed.forEach((n) => { changes[n] = null; });
    return { names: subs.map((r) => r.name), changes };
  };
  return { read };
}
