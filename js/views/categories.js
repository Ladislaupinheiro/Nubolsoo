/* =========================================================
   views/categories.js — Gestão de categorias: listagem e formulário de criação/edição.
   ========================================================= */

import { CAT_ICON_ORDER, catIconSvg, guessCatIcon } from '../core/cat-icons.js';
import { CATEGORY_PALETTE } from '../core/constants.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catList } from '../core/finance-selectors.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml } from '../ui/widgets.js';

function categoryRow(c) {
  return el(`
    <div class="list-item" data-action="open-category-sheet" data-id="${c.id}">
      ${catDotHtml(c.name, c.type)}
      <div class="list-item__body"><div class="list-item__title">${escapeHtml(c.name)}</div></div>
    </div>
  `);
}

export function openCategoriesSheet() {
  const body = el(`
    <div class="stack">
      <div class="row-between">
        <p class="section-title">Despesas</p>
        <button type="button" class="btn btn-sm btn-ghost" data-action="open-category-sheet" data-type="expense">+ Nova</button>
      </div>
      <div class="stack" id="catExpenseList"></div>
      <hr class="rule">
      <div class="row-between">
        <p class="section-title">Receitas</p>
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
  else expHolder.appendChild(el(`<p class="t-foot">Nenhuma categoria de despesa.</p>`));
  if (incCats.length) incCats.forEach((c) => incHolder.appendChild(categoryRow(c)));
  else incHolder.appendChild(el(`<p class="t-foot">Nenhuma categoria de receita.</p>`));
  openSheet('Categorias', body);
}

export function openCategorySheet(existing, forcedType) {
  const type = forcedType || (existing ? existing.type : 'expense');
  let color = existing ? existing.color : CATEGORY_PALETTE[0];
  let icon = existing && existing.icon ? existing.icon : null; // null = segue o nome
  const body = el(`
    <form class="stack" id="categoryForm">
      <div class="cat-preview"><div class="cat-dot cat-dot--lg" id="catPreview"></div></div>
      <div class="segmented" id="catTypeSeg">
        <button type="button" class="${type === 'expense' ? 'active expense' : ''}" data-type="expense">Despesa</button>
        <button type="button" class="${type === 'income' ? 'active income' : ''}" data-type="income">Receita</button>
      </div>
      <div class="field">
        <label>Nome da categoria</label>
        <input class="input" type="text" name="name" placeholder="Ex: Assinaturas" value="${existing ? escapeHtml(existing.name) : ''}" maxlength="24" required autofocus>
      </div>
      <div class="field">
        <label>Cor</label>
        <div class="chip-group" id="catColorChips">
          ${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch ${c === color ? 'active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="Cor ${c.slice(1)}"></button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Ícone</label>
        <div class="icon-grid" id="catIconGrid">
          ${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${k}">${catIconSvg(k)}</button>`).join('')}
        </div>
      </div>
      <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Adicionar categoria'}</button>
      ${existing && STATE.categories.filter((c) => c.type === type && c.id !== existing.id).length ? `
        <div class="field mt-2"><label>Arrumar: fundir noutra categoria</label>
          <select class="input" name="mergeInto"><option value="">Escolher categoria…</option>${STATE.categories.filter((c) => c.type === type && c.id !== existing.id).map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select>
          <button type="button" class="btn btn-block mt-2" id="mergeBtn">Fundir</button>
        </div>` : ''}
      ${existing ? `<button type="button" class="btn btn-danger btn-block" data-action="delete-category" data-id="${existing.id}">Eliminar categoria</button>` : ''}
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

  const mergeBtn = qs('#mergeBtn', body);
  if (mergeBtn) {
    mergeBtn.addEventListener('click', async () => {
      const target = STATE.categories.find((c) => c.id === body.mergeInto.value);
      if (!target) { showToast('Escolhe a categoria de destino', 'warn'); return; }
      const ok = await askConfirm(`Passar todos os movimentos de <b>${escapeHtml(existing.name)}</b> para <b>${escapeHtml(target.name)}</b> e eliminar “${escapeHtml(existing.name)}”?`, 'Fundir');
      if (!ok) return;
      await mergeCategories(existing, target);
      closeSheet();
      openCategoriesSheet();
      render();
      showToast('Categorias fundidas');
    });
  }

  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = e.target.name.value.trim();
    if (!name) { showToast('Indica um nome', 'warn'); return; }
    const dup = STATE.categories.find((c) => c.type === type && c.name.toLowerCase() === name.toLowerCase() && (!existing || c.id !== existing.id));
    if (dup) { showToast('Já existe uma categoria com este nome', 'warn'); return; }
    const record = { id: existing ? existing.id : DB.uid(), name, type, color, icon: icon || guessCatIcon(name) };
    await DB.put('categories', record);
    if (existing && existing.name !== name && existing.type === type) await renameCategoryRefs(existing, name);
    await loadState();
    closeSheet();
    openCategoriesSheet();
    render();
    showToast(existing ? 'Categoria atualizada' : 'Categoria adicionada');
  });

  openSheet(existing ? 'Editar categoria' : 'Nova categoria', body);
}

/** Os movimentos, regras e limites guardam a categoria pelo nome: ao renomear, acompanham. */
async function renameCategoryRefs(old, newName) {
  for (const t of STATE.transactions.filter((x) => x.type === old.type && x.category === old.name)) {
    await DB.put('transactions', { ...t, category: newName });
  }
  for (const r of STATE.recurring.filter((x) => x.type === old.type && x.category === old.name)) {
    await DB.put('recurring', { ...r, category: newName });
  }
  if (old.type === 'expense') {
    for (const p of STATE.budgetPlans.filter((x) => x.limits && x.limits[old.name])) {
      const limits = { ...p.limits, [newName]: p.limits[old.name] };
      delete limits[old.name];
      await DB.put('budgetPlans', { ...p, limits });
    }
  }
}

/** Passa movimentos, regras recorrentes e limite de orçamento de `src` para `dst` e elimina `src`. */
async function mergeCategories(src, dst) {
  for (const t of STATE.transactions.filter((x) => x.type === src.type && x.category === src.name)) {
    await DB.put('transactions', { ...t, category: dst.name });
  }
  for (const r of STATE.recurring.filter((x) => x.type === src.type && x.category === src.name)) {
    await DB.put('recurring', { ...r, category: dst.name });
  }
  if (src.type === 'expense') {
    for (const p of STATE.budgetPlans.filter((x) => x.limits && x.limits[src.name])) {
      const limits = { ...p.limits, [dst.name]: (p.limits[dst.name] || 0) + p.limits[src.name] };
      delete limits[src.name];
      await DB.put('budgetPlans', { ...p, limits });
    }
  }
  await DB.delete('categories', src.id);
  await loadState();
}
