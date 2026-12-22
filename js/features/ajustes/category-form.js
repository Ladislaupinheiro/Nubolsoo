/* =========================================================
   features/ajustes/category-form.js — Criar, editar e juntar categorias.
   ========================================================= */

import { guessCatIcon } from '../../core/cat-rules.js';
import { COLOR_NAMES, colorVar } from '../../core/colors.js';
import { CATEGORY_PALETTE } from '../../core/constants.js';
import { uid } from '../../core/ids.js';
import { emptyFilter, STATE, UI } from '../../core/state.js';
import { mergeCategories, saveCategory } from '../../data/categories.js';
import { CAT_ICON_NAMES, CAT_ICON_ORDER, catIconSvg } from '../../shared/cat-icons.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { onSubmit, onTap } from '../../shared/form.js';
import { icon, iconCheck, iconMoreDots, iconTrash } from '../../shared/icons.js';
import { render } from '../../shared/navigate.js';
import { askConfirm, closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { isSupport, openCategoriesSheet } from './categories.js';
import { subsHtml, wireSubs } from './category-subs.js';

/** As 9 cores: as 8 de escolher e o cinzento neutro. */
const COLORS = [...CATEGORY_PALETTE, 'c0'];

const COLOR_LABEL = { ...COLOR_NAMES, c0: 'Cinzento' };
const iconMerge = icon('<path d="M6 4v5a4 4 0 0 0 4 4h8M14 9l4 4-4 4"/><path d="M6 20v-4"/>');

/** Os ícones à vista (os mais usados); os outros ficam em "Mais ícones". */
const COMMON_ICONS = ['cart', 'coffee', 'bread', 'basket', 'home', 'car', 'heart', 'pill', 'book', 'shirt', 'gift', 'briefcase', 'phone', 'bolt', 'users', 'dots'];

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
      ${subsHtml()}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar' : 'Adicionar categoria'}</button>
      </div>
    </form>
  `);

  // troca de tipo re-renderiza a sheet (mesmo padrão do formulário de movimento)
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

  const subs = wireSubs(body, existing, type);

  const mergeBtn = qs('#mergeBtn', body);
  if (mergeBtn) {
    onTap(mergeBtn, async () => {
      const target = STATE.categories.find((c) => c.id === body.mergeInto.value);
      if (!target) { showToast('Escolhe a categoria de destino', 'warn'); return; }
      const ok = await askConfirm(`Passar todos os movimentos de <b>${escapeHtml(existing.name)}</b> para <b>${escapeHtml(target.name)}</b> e apagar “${escapeHtml(existing.name)}”?`, 'Juntar');
      if (!ok) return;
      await mergeCategories(existing, target);
      UI.txFilter = emptyFilter();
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
    const list = subs.read();
    if (!list) return;
    const record = { id: existing ? existing.id : uid(), name, type, color, icon: icon || guessCatIcon(name), subs: list.names };
    if (await saveCategory(record, existing, list.changes)) UI.txFilter = emptyFilter(); // um filtro com o nome antigo não encontrava nada
    if (existing && UI.biCat === existing.name) UI.biCat = name;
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
