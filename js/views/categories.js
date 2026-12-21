/* =========================================================
   views/categories.js — Gestão de categorias: a lista (Ajustes) e a folha de criar/editar: o ícone grande, o nome,
   a cor (9), o ícone (12 à vista, os outros dobrados) e o que há "dentro dela" (subcategorias, opcionais, que se
   escolhem ao registar). Juntar a outra e apagar ficam no ⋮. Renomear ou tirar acompanha movimentos e recorrentes.
   ========================================================= */

import { CAT_ICON_NAMES, CAT_ICON_ORDER, catIconSvg, guessCatIcon } from '../core/cat-icons.js';
import { CATEGORY_PALETTE, SUPPORT_CAT } from '../core/constants.js';
import { COLOR_NAMES, colorVar } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catList } from '../core/finance-selectors.js';
import { icon, iconCheck, iconChevronRight, iconMoreDots, iconPlus, iconTrash } from '../core/icons.js';
import { STATE, UI, emptyFilter, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit, onTap } from '../ui/form.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml, subIconHtml } from '../ui/widgets.js';

const isSupport = (c) => c.type === 'expense' && c.name === SUPPORT_CAT;
/** As 9 cores: as 8 de escolher e o cinzento neutro. */
const COLORS = [...CATEGORY_PALETTE, 'c0'];
const COLOR_LABEL = { ...COLOR_NAMES, c0: 'Cinzento' };
/** Os ícones à vista (os mais usados); os outros ficam em "Mais ícones". */
const iconMerge = icon('<path d="M6 4v5a4 4 0 0 0 4 4h8M14 9l4 4-4 4"/><path d="M6 20v-4"/>');
const COMMON_ICONS = ['cart', 'coffee', 'bread', 'basket', 'home', 'car', 'heart', 'pill', 'book', 'shirt', 'gift', 'briefcase', 'phone', 'bolt', 'users', 'dots'];

/** Uma categoria: o nome e, por baixo, tudo o que tem dentro (subcategorias em etiquetas com o seu ícone, inteiras). */
function categoryRow(c) {
  const subs = c.subs || [];
  return `
    <div class="cats-row" role="button" tabindex="0" data-action="open-category-sheet" data-id="${c.id}" aria-label="${escapeHtml(c.name)}${subs.length ? `: ${escapeHtml(subs.join(', '))}` : ''}">
      ${catDotHtml(c.name, c.type)}
      <div class="cats-row__body">
        <b class="cats-row__name">${escapeHtml(c.name)}</b>
        ${subs.length
          ? `<div class="cats-row__subs" style="--tc:${colorVar(c.color || 'c0')}">${subs.map((n) => `<span class="cats-sub">${subIconHtml(c.name, c.type, n)}${escapeHtml(n)}</span>`).join('')}</div>`
          : ''}
      </div>
      ${iconChevronRight}
    </div>`;
}

/** Quantos movimentos usam esta subcategoria. */
const subUse = (cat, type, sub) => STATE.transactions.filter((t) => t.type === type && t.category === cat && t.sub === sub).length;

/** O separador escolhido na lista (fica ao voltar de editar uma categoria). */
let catTab = 'expense';
const TABS = [['expense', 'Saídas'], ['income', 'Entradas']];

/** As categorias, uma lista de cada vez: Saídas | Entradas no topo, para trocar sem descer a página. */
export function openCategoriesSheet(type = catTab) {
  catTab = type === 'income' ? 'income' : 'expense';
  const body = el(`
    <div class="stack cats">
      <div class="segmented cats-seg" role="tablist" aria-label="Categorias de">
        ${TABS.map(([t, label]) => `<button type="button" role="tab" data-type="${t}" aria-controls="catsList">${label}<span class="cats-seg__n">${catList(t).length}</span></button>`).join('')}
      </div>
      <div class="cats-bar">
        <span class="cats-bar__txt" id="catsTxt"></span>
        <button type="button" class="btn btn-sm cats-bar__new" id="catsNew" data-action="open-category-sheet">${iconPlus}Nova</button>
      </div>
      <div class="list cats-list" id="catsList" role="tabpanel"></div>
    </div>`);
  const draw = () => {
    const cats = catList(catTab);
    qsa('.cats-seg button', body).forEach((b) => { const on = b.dataset.type === catTab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
    qs('#catsNew', body).dataset.type = catTab;
    qs('#catsTxt', body).textContent = catTab === 'income' ? 'De onde vem o teu dinheiro' : 'Para onde vai o teu dinheiro';
    qs('#catsList', body).innerHTML = cats.length ? cats.map(categoryRow).join('')
      : `<p class="t-foot cats-none">Ainda não há categorias de ${catTab === 'income' ? 'entrada' : 'saída'}.</p>`;
  };
  qsa('.cats-seg button', body).forEach((b) => b.addEventListener('click', () => { catTab = b.dataset.type; draw(); }));
  draw();
  openSheet('Categorias', body);
}

/** opts.from = 'page': aberta na página da categoria (ao guardar, fica lá em vez de voltar à lista). */
export function openCategorySheet(existing, forcedType, opts = {}) {
  // Os movimentos guardam a categoria pelo nome e pelo tipo: depois de criada, o tipo já não muda (ficavam sem categoria).
  const type = existing ? existing.type : forcedType || 'expense';
  // "Apoio a pessoas" é o que liga o apoio à página de cada pessoa: não muda de nome nem se junta a outra.
  const fixed = !!existing && isSupport(existing);
  const others = fixed ? [] : STATE.categories.filter((c) => existing && c.type === type && c.id !== existing.id && !isSupport(c));
  const fromPage = opts.from === 'page';
  let color = existing ? existing.color || 'c0' : CATEGORY_PALETTE[0];
  let icon = existing && existing.icon ? existing.icon : null; // null = segue o nome
  const firstKey = icon || guessCatIcon(existing ? existing.name : '');
  const shown = [...new Set([firstKey, ...COMMON_ICONS])].filter((k) => CAT_ICON_NAMES[k]).slice(0, 12);
  const hidden = CAT_ICON_ORDER.filter((k) => !shown.includes(k));
  const iconBtn = (k) => `<button type="button" class="an-icon" data-icon="${k}" aria-label="${CAT_ICON_NAMES[k]}" aria-pressed="false">${catIconSvg(k)}</button>`;
  const body = el(`
    <form class="stack an-catform" id="categoryForm">
      ${existing ? `
      <div class="more-menu an-catmenu" id="catMenu" role="menu" hidden>
        ${others.length ? `<button type="button" role="menuitem" class="more-menu__item" id="catMergeOpen">${iconMerge}Juntar a outra categoria</button>` : ''}
        <button type="button" role="menuitem" class="more-menu__item" data-action="delete-category" data-id="${existing.id}">${iconTrash}Apagar categoria</button>
      </div>
      ${others.length ? `
      <div class="field an-merge" id="catMerge" hidden>
        <label for="catMergeSel">Juntar a outra categoria</label>
        <select class="input" id="catMergeSel" name="mergeInto"><option value="">Escolher categoria…</option>${others.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select>
        <span>Os movimentos passam para a escolhida e esta categoria sai da lista.</span>
        <button type="button" class="btn btn-block" id="mergeBtn">Juntar</button>
      </div>` : ''}` : ''}
      <div class="an-catpreview"><div class="cat-dot cat-dot--lg" id="catPreview"></div><b id="catPreviewName"></b></div>
      ${existing ? '' : `<div class="segmented" id="catTypeSeg">
        <button type="button" class="${type === 'expense' ? 'active expense' : ''}" data-type="expense">Saída</button>
        <button type="button" class="${type === 'income' ? 'active income' : ''}" data-type="income">Entrada</button>
      </div>`}
      <div class="field">
        <label for="catName">Nome</label>
        <input class="input" id="catName" type="text" name="name" placeholder="Ex: Assinaturas" value="${existing ? escapeHtml(existing.name) : ''}" maxlength="24" required ${fixed ? 'readonly' : existing ? '' : 'autofocus'}>
        ${fixed ? '<span>O nome não muda: é o que junta aqui o apoio que dás em Pessoas.</span>' : ''}
      </div>
      <div class="field">
        <label id="catColorL">Cor</label>
        <div class="an-colors" id="catColorChips" role="group" aria-labelledby="catColorL">
          ${COLORS.map((c) => `<button type="button" class="color-swatch" data-color="${c}" style="background:${colorVar(c)}" aria-label="${COLOR_LABEL[c]}" aria-pressed="false">${iconCheck}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label id="catIconL">Ícone</label>
        <div class="an-icons" id="catIconGrid" role="group" aria-labelledby="catIconL">${shown.map(iconBtn).join('')}</div>
        <details class="bd-more an-moreicons"><summary>Mais ícones</summary><div class="an-icons">${hidden.map(iconBtn).join('')}</div></details>
      </div>
      <div class="field">
        <label id="catSubsL">Dentro dela <span class="opt">· opcional</span></label>
        <div class="chip-group" id="catSubs" role="group" aria-labelledby="catSubsL"></div>
        <div class="an-subedit" id="catSubEdit" hidden>
          <input class="input" type="text" name="subName" maxlength="24" placeholder="Ex: Supermercado" autocomplete="off" enterkeyhint="done" aria-label="Nome da subcategoria">
          <button type="button" class="btn btn-sm" id="catSubOk">Feito</button>
          <button type="button" class="btn btn-sm btn-ghost" id="catSubDel">Tirar</button>
        </div>
        <span id="catSubNote">Toca numa para mudar o nome ou tirá-la.</span>
      </div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar' : 'Adicionar categoria'}</button>
      </div>
    </form>
  `);

  // troca de tipo re-renderiza a sheet (mesmo padrão do formulário de lançamento)
  qsa('#catTypeSeg button', body).forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.type === type) return;
      openCategorySheet(existing, btn.dataset.type, opts);
    });
  });
  // Pré-visualização ao vivo: cor + ícone (escolhido, ou sugerido pelo nome enquanto não se escolhe) + nome.
  const preview = qs('#catPreview', body);
  const previewName = qs('#catPreviewName', body);
  const sync = () => {
    const key = icon || guessCatIcon(body.name.value);
    preview.style.setProperty('--tc', colorVar(color));
    preview.innerHTML = catIconSvg(key);
    previewName.textContent = body.name.value.trim() || 'Nova categoria';
    qsa('.an-icon', body).forEach((b) => { const on = b.dataset.icon === key; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    qsa('#catColorChips .color-swatch', body).forEach((s) => { const on = s.dataset.color === color; s.classList.toggle('active', on); s.setAttribute('aria-pressed', String(on)); });
  };
  sync();
  body.name.addEventListener('input', sync);
  qsa('#catColorChips .color-swatch', body).forEach((sw) => sw.addEventListener('click', () => { color = sw.dataset.color; sync(); }));
  qsa('.an-icon', body).forEach((b) => b.addEventListener('click', () => { icon = b.dataset.icon; sync(); }));

  // Subcategorias: chips; tocar num abre o campo para mudar o nome ou tirar; "+ Nova" junta.
  // Só se gravam com a categoria. `orig` = o nome guardado (para renomear nos movimentos).
  const rows = (existing && existing.type === type ? existing.subs || [] : []).map((n) => ({ orig: n, name: n }));
  const removed = [];
  const subsBox = qs('#catSubs', body);
  const edit = qs('#catSubEdit', body);
  const note = qs('#catSubNote', body);
  let editing = null; // índice, 'new' ou null
  const drawSubs = () => {
    subsBox.innerHTML = rows.map((r, i) => `<button type="button" class="chip${editing === i ? ' active' : ''}" data-edit="${i}">${escapeHtml(r.name)}</button>`).join('')
      + `<button type="button" class="chip${editing === 'new' ? ' active' : ''}" data-edit="new">+ Nova</button>`;
    edit.hidden = editing === null;
    qs('#catSubDel', body).hidden = editing === 'new';
    const r = typeof editing === 'number' ? rows[editing] : null;
    const n = r && r.orig && existing ? subUse(existing.name, type, r.orig) : 0;
    note.textContent = editing === 'new' ? 'Ex: em Alimentação, Supermercado ou Praça.'
      : r ? (n ? `${n === 1 ? '1 movimento usa' : `${n} movimentos usam`} esta subcategoria.` : 'Nenhum movimento a usa ainda.')
      : rows.length ? 'Toca numa para mudar o nome ou tirá-la.' : 'Sem subcategorias: os movimentos ficam só na categoria.';
  };
  drawSubs();
  const openEdit = (k) => {
    editing = k;
    body.subName.value = typeof k === 'number' ? rows[k].name : '';
    drawSubs();
    body.subName.focus();
  };
  const commit = () => {
    const name = body.subName.value.trim();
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
  qs('#catSubOk', body).addEventListener('click', commit);
  body.subName.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
  qs('#catSubDel', body).addEventListener('click', async () => {
    if (typeof editing !== 'number') return;
    const r = rows[editing];
    const n = r.orig && existing ? subUse(existing.name, type, r.orig) : 0;
    if (n && !(await askConfirm(`Tirar “${escapeHtml(r.orig)}”?`, 'Tirar', true, `${n === 1 ? 'O movimento fica' : `Os ${n} movimentos ficam`} só em ${escapeHtml(existing.name)}, sem subcategoria.`))) return;
    if (r.orig) removed.push(r.orig);
    rows.splice(editing, 1);
    editing = null;
    drawSubs();
  });

  const mergeBtn = qs('#mergeBtn', body);
  if (mergeBtn) {
    onTap(mergeBtn, async () => {
      const target = STATE.categories.find((c) => c.id === body.mergeInto.value);
      if (!target) { showToast('Escolhe a categoria de destino', 'warn'); return; }
      const ok = await askConfirm(`Passar todos os movimentos de <b>${escapeHtml(existing.name)}</b> para <b>${escapeHtml(target.name)}</b> e apagar “${escapeHtml(existing.name)}”?`, 'Juntar');
      if (!ok) return;
      await mergeCategories(existing, target);
      if (UI.biCat === existing.name) { UI.biCat = target.name; UI.biProduct = null; }
      closeSheet();
      if (!fromPage) openCategoriesSheet(type);
      render();
      showToast(`Movimentos passados para ${target.name}`);
    });
  }

  onSubmit(body, async () => {
    const name = body.name.value.trim();
    if (!name) { showToast('Indica um nome', 'warn'); return; }
    const dup = STATE.categories.find((c) => c.type === type && c.name.toLowerCase() === name.toLowerCase() && (!existing || c.id !== existing.id));
    if (dup) { showToast('Já existe uma categoria com este nome', 'warn'); return; }
    if (!commit()) return;
    const subs = rows.map((r) => ({ ...r, name: r.name.trim() }));
    if (new Set(subs.map((r) => r.name.toLowerCase())).size !== subs.length) { showToast('Há subcategorias repetidas', 'warn'); return; }
    const record = { id: existing ? existing.id : DB.uid(), name, type, color, icon: icon || guessCatIcon(name), subs: subs.map((r) => r.name) };
    // O que muda nos movimentos: o nome da categoria e as subcategorias renomeadas (ou tiradas: null).
    const subMap = {};
    subs.forEach((r) => { if (r.orig && r.orig !== r.name) subMap[r.orig] = r.name; });
    removed.forEach((n) => { subMap[n] = null; });
    const refs = existing && (existing.name !== name || Object.keys(subMap).length) ? categoryRefOps(existing, name, subMap) : [];
    await DB.batch([['put', 'categories', record], ...refs]);
    if (refs.length) UI.txFilter = emptyFilter(); // um filtro com o nome antigo não encontrava nada
    if (existing && UI.biCat === existing.name) UI.biCat = name;
    await loadState();
    closeSheet();
    if (!fromPage) openCategoriesSheet(type);
    render();
    showToast(existing ? 'Categoria atualizada' : 'Categoria adicionada');
  });

  const more = existing ? `<button type="button" class="sheet__more" aria-label="Mais opções da categoria" aria-expanded="false" aria-controls="catMenu">${iconMoreDots}</button>` : '';
  openSheet(existing ? 'Editar categoria' : 'Nova categoria', body, { head: more });
  // O ⋮ mostra (ou esconde) as opções escondidas: juntar a outra e apagar.
  const moreBtn = existing ? qs('#sheetOverlay .sheet__more') : null;
  if (moreBtn) {
    const menu = qs('#catMenu', body);
    moreBtn.addEventListener('click', () => {
      menu.hidden = !menu.hidden;
      moreBtn.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) { const f = qs('.more-menu__item', menu); if (f) f.focus(); }
    });
    const mo = qs('#catMergeOpen', body);
    if (mo) mo.addEventListener('click', () => { qs('#catMerge', body).hidden = false; menu.hidden = true; moreBtn.setAttribute('aria-expanded', 'false'); body.mergeInto.focus(); });
  }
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
