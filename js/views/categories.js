/* =========================================================
   views/categories.js — Gestão de categorias: listagem e formulário de criação/edição, com as subcategorias
   (opcionais, criam-se aqui e escolhem-se ao registar). Renomear ou tirar acompanha movimentos e recorrentes.
   ========================================================= */

import { CAT_ICON_NAMES, CAT_ICON_ORDER, catIconSvg, guessCatIcon } from '../core/cat-icons.js';
import { CATEGORY_PALETTE, SUPPORT_CAT } from '../core/constants.js';
import { COLOR_NAMES, colorVar } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catList } from '../core/finance-selectors.js';
import { STATE, UI, emptyFilter, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit, onTap } from '../ui/form.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml } from '../ui/widgets.js';

const isSupport = (c) => c.type === 'expense' && c.name === SUPPORT_CAT;

function categoryRow(c) {
  const subs = c.subs || [];
  return el(`
    <div class="list-item" role="button" tabindex="0" data-action="open-category-sheet" data-id="${c.id}">
      ${catDotHtml(c.name, c.type)}
      <div class="list-item__body"><div class="list-item__title">${escapeHtml(c.name)}</div>${subs.length ? `<div class="list-item__sub">${escapeHtml(subs.join(' · '))}</div>` : ''}</div>
    </div>
  `);
}

/** Quantos movimentos usam esta subcategoria. */
const subUse = (cat, type, sub) => STATE.transactions.filter((t) => t.type === type && t.category === cat && t.sub === sub).length;

export function openCategoriesSheet() {
  const body = el(`
    <div class="stack">
      <div class="row-between">
        <p class="section-title">Saídas</p>
        <button type="button" class="btn btn-sm btn-ghost" data-action="open-category-sheet" data-type="expense">+ Nova</button>
      </div>
      <div class="stack" id="catExpenseList"></div>
      <hr class="rule">
      <div class="row-between">
        <p class="section-title">Entradas</p>
        <button type="button" class="btn btn-sm btn-ghost" data-action="open-category-sheet" data-type="income">+ Nova</button>
      </div>
      <div class="stack" id="catIncomeList"></div>
    </div>
  `);
  const expHolder = qs('#catExpenseList', body);
  const incHolder = qs('#catIncomeList', body);
  const expCats = catList('expense');
  const incCats = catList('income');
  if (expCats.length) expCats.forEach((c) => expHolder.appendChild(categoryRow(c)));
  else expHolder.appendChild(el(`<p class="t-foot">Nenhuma categoria de saída.</p>`));
  if (incCats.length) incCats.forEach((c) => incHolder.appendChild(categoryRow(c)));
  else incHolder.appendChild(el(`<p class="t-foot">Nenhuma categoria de entrada.</p>`));
  openSheet('Categorias', body);
}

export function openCategorySheet(existing, forcedType) {
  // Os movimentos guardam a categoria pelo nome e pelo tipo: depois de criada, o tipo já não muda (ficavam sem categoria).
  const type = existing ? existing.type : forcedType || 'expense';
  // "Apoio a pessoas" é o que liga o apoio à página de cada pessoa: não muda de nome nem se junta a outra.
  const fixed = !!existing && isSupport(existing);
  const others = fixed ? [] : STATE.categories.filter((c) => existing && c.type === type && c.id !== existing.id && !isSupport(c));
  let color = existing ? existing.color : CATEGORY_PALETTE[0];
  let icon = existing && existing.icon ? existing.icon : null; // null = segue o nome
  const body = el(`
    <form class="stack" id="categoryForm">
      <div class="cat-preview"><div class="cat-dot cat-dot--lg" id="catPreview"></div></div>
      ${existing ? '' : `<div class="segmented" id="catTypeSeg">
        <button type="button" class="${type === 'expense' ? 'active expense' : ''}" data-type="expense">Saída</button>
        <button type="button" class="${type === 'income' ? 'active income' : ''}" data-type="income">Entrada</button>
      </div>`}
      <div class="field">
        <label>Nome da categoria</label>
        <input class="input" type="text" name="name" placeholder="Ex: Assinaturas" value="${existing ? escapeHtml(existing.name) : ''}" maxlength="24" required ${fixed ? 'readonly' : 'autofocus'}>
        ${fixed ? '<p class="t-foot">O nome não muda: é o que junta aqui o apoio que dás em Pessoas.</p>' : ''}
      </div>
      <div class="field">
        <label>Cor</label>
        <div class="chip-group" id="catColorChips">
          ${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch ${c === color ? 'active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="${COLOR_NAMES[c]}"></button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Subcategorias <span class="opt">· opcionais, para ver onde vai o dinheiro lá dentro</span></label>
        <div class="sub-edit" id="catSubs"></div>
        <div class="sub-add"><input class="input" type="text" name="newSub" maxlength="24" placeholder="Ex: Supermercado" autocomplete="off" enterkeyhint="done" aria-label="Nova subcategoria"><button type="button" class="btn btn-sm" id="catSubAdd">Juntar</button></div>
      </div>
      <div class="field">
        <label>Ícone</label>
        <div class="icon-grid" id="catIconGrid">
          ${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${CAT_ICON_NAMES[k]}">${catIconSvg(k)}</button>`).join('')}
        </div>
      </div>
      ${others.length ? `
        <details class="kp-more"><summary>Juntar a outra categoria</summary><div class="field">
          <select class="input" name="mergeInto"><option value="">Escolher categoria…</option>${others.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select>
          <button type="button" class="btn btn-block mt-2" id="mergeBtn">Juntar</button>
        </div></details>` : ''}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Adicionar categoria'}</button>
        ${existing ? `<button type="button" class="btn btn-danger btn-block" data-action="delete-category" data-id="${existing.id}">Apagar categoria</button>` : ''}
      </div>
    </form>
  `);

  // troca de tipo re-renderiza a sheet (mesmo padrão do formulário de lançamento)
  qsa('#catTypeSeg button', body).forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.type === type) return;
      closeSheet();
      openCategorySheet(existing, btn.dataset.type);
    });
  });
  // Pré-visualização ao vivo: cor + ícone (escolhido, ou sugerido pelo nome enquanto não se escolhe).
  const preview = qs('#catPreview', body);
  const grid = qs('#catIconGrid', body);
  const sync = () => {
    const key = icon || guessCatIcon(body.name.value);
    preview.style.setProperty('--tc', colorVar(color));
    preview.innerHTML = catIconSvg(key);
    grid.style.setProperty('--c', colorVar(color));
    qsa('.icon-grid__btn', grid).forEach((b) => b.classList.toggle('active', b.dataset.icon === key));
  };
  sync();
  body.name.addEventListener('input', sync);
  qsa('#catColorChips .color-swatch', body).forEach((sw) => {
    sw.addEventListener('click', () => {
      qsa('#catColorChips .color-swatch', body).forEach((s) => s.classList.remove('active'));
      sw.classList.add('active');
      color = sw.dataset.color;
      sync();
    });
  });
  qsa('.icon-grid__btn', grid).forEach((b) => b.addEventListener('click', () => { icon = b.dataset.icon; sync(); }));

  // Subcategorias: editam-se aqui e só se gravam com a categoria. `orig` = o nome guardado (para renomear nos movimentos).
  const rows = (existing && existing.type === type ? existing.subs || [] : []).map((n) => ({ orig: n, name: n }));
  const removed = [];
  const subsBox = qs('#catSubs', body);
  const drawSubs = () => {
    subsBox.innerHTML = rows.map((r, i) => {
      const n = r.orig && existing ? subUse(existing.name, type, r.orig) : 0;
      return `<div class="sub-edit__row"><input class="input" type="text" maxlength="24" value="${escapeHtml(r.name)}" data-i="${i}" aria-label="Nome da subcategoria"><small>${n ? (n === 1 ? '1 mov.' : `${n} mov.`) : ''}</small><button type="button" class="sub-edit__del" data-del="${i}" aria-label="Tirar ${escapeHtml(r.name)}">×</button></div>`;
    }).join('') || '<p class="t-foot">Sem subcategorias: os movimentos ficam só na categoria.</p>';
  };
  drawSubs();
  subsBox.addEventListener('input', (e) => { const i = e.target.dataset.i; if (i !== undefined) rows[Number(i)].name = e.target.value; });
  subsBox.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    const r = rows[Number(b.dataset.del)];
    const n = r.orig && existing ? subUse(existing.name, type, r.orig) : 0;
    if (n && !(await askConfirm(`Tirar “${escapeHtml(r.orig)}”?`, 'Tirar', true, `${n === 1 ? 'O movimento fica' : `Os ${n} movimentos ficam`} só em ${escapeHtml(existing.name)}, sem subcategoria.`))) return;
    if (r.orig) removed.push(r.orig);
    rows.splice(Number(b.dataset.del), 1);
    drawSubs();
  });
  const addSub = () => {
    const name = body.newSub.value.trim();
    if (!name) return;
    if (rows.some((r) => r.name.trim().toLowerCase() === name.toLowerCase())) { showToast('Já existe essa subcategoria', 'warn'); return; }
    rows.push({ orig: null, name });
    body.newSub.value = '';
    drawSubs();
  };
  qs('#catSubAdd', body).addEventListener('click', addSub);
  body.newSub.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } });

  const mergeBtn = qs('#mergeBtn', body);
  if (mergeBtn) {
    onTap(mergeBtn, async () => {
      const target = STATE.categories.find((c) => c.id === body.mergeInto.value);
      if (!target) { showToast('Escolhe a categoria de destino', 'warn'); return; }
      const ok = await askConfirm(`Passar todos os movimentos de <b>${escapeHtml(existing.name)}</b> para <b>${escapeHtml(target.name)}</b> e apagar “${escapeHtml(existing.name)}”?`, 'Juntar');
      if (!ok) return;
      await mergeCategories(existing, target);
      closeSheet();
      openCategoriesSheet();
      render();
      showToast(`Movimentos passados para ${target.name}`);
    });
  }

  onSubmit(body, async () => {
    const name = body.name.value.trim();
    if (!name) { showToast('Indica um nome', 'warn'); return; }
    const dup = STATE.categories.find((c) => c.type === type && c.name.toLowerCase() === name.toLowerCase() && (!existing || c.id !== existing.id));
    if (dup) { showToast('Já existe uma categoria com este nome', 'warn'); return; }
    if (body.newSub.value.trim()) addSub();
    const subs = rows.map((r) => ({ ...r, name: r.name.trim() }));
    if (subs.some((r) => !r.name)) { showToast('Dá um nome a cada subcategoria (ou tira-a)', 'warn'); return; }
    if (new Set(subs.map((r) => r.name.toLowerCase())).size !== subs.length) { showToast('Há subcategorias repetidas', 'warn'); return; }
    const record = { id: existing ? existing.id : DB.uid(), name, type, color, icon: icon || guessCatIcon(name), subs: subs.map((r) => r.name) };
    // O que muda nos movimentos: o nome da categoria e as subcategorias renomeadas (ou tiradas: null).
    const subMap = {};
    subs.forEach((r) => { if (r.orig && r.orig !== r.name) subMap[r.orig] = r.name; });
    removed.forEach((n) => { subMap[n] = null; });
    const refs = existing && (existing.name !== name || Object.keys(subMap).length) ? categoryRefOps(existing, name, subMap) : [];
    await DB.batch([['put', 'categories', record], ...refs]);
    if (refs.length) UI.txFilter = emptyFilter(); // um filtro com o nome antigo não encontrava nada
    await loadState();
    closeSheet();
    openCategoriesSheet();
    render();
    showToast(existing ? 'Categoria atualizada' : 'Categoria adicionada');
  });

  openSheet(existing ? 'Editar categoria' : 'Nova categoria', body);
}

/**
 * Os movimentos, regras e limites guardam a categoria (e a subcategoria) pelo nome: ao renomear, acompanham.
 * subMap: { nomeAntigo: nomeNovo } para subcategorias renomeadas, ou { nome: null } para as tiradas. Devolve as gravações.
 */
function categoryRefOps(old, newName, subMap = {}) {
  const patch = (x) => {
    const out = { ...x, category: newName };
    if (x.sub && x.sub in subMap) { if (subMap[x.sub]) out.sub = subMap[x.sub]; else delete out.sub; }
    return out;
  };
  const ops = [];
  ['transactions', 'recurring'].forEach((store) => STATE[store].filter((x) => x.type === old.type && x.category === old.name)
    .forEach((x) => ops.push(['put', store, patch(x)])));
  if (old.type === 'expense' && newName !== old.name) {
    STATE.budgetPlans.filter((x) => x.limits && x.limits[old.name]).forEach((p) => {
      // Ao juntar, os dois limites somam-se.
      const limits = { ...p.limits, [newName]: (p.limits[newName] || 0) + p.limits[old.name] };
      delete limits[old.name];
      ops.push(['put', 'budgetPlans', { ...p, limits }]);
    });
  }
  return ops;
}

/** Passa movimentos, regras recorrentes e limite de orçamento de `src` para `dst` e elimina `src`.
 *  As subcategorias de `src` juntam-se às de `dst`, para os movimentos não perderem o detalhe. */
async function mergeCategories(src, dst) {
  const subs = [...(dst.subs || [])];
  (src.subs || []).forEach((s) => { if (!subs.includes(s)) subs.push(s); });
  await DB.batch([['put', 'categories', { ...dst, subs }], ...categoryRefOps(src, dst.name), ['delete', 'categories', src.id]]);
  UI.txFilter = emptyFilter();
  await loadState();
}
