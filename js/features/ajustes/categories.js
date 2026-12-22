/* =========================================================
   features/ajustes/categories.js — A lista das categorias (Ajustes). A folha de criar/editar está em category-form.js: o nome,
   a cor (9), o ícone (12 à vista, os outros dobrados) e o que há "dentro dela" (subcategorias, opcionais, que se
   escolhem ao registar). Juntar a outra e apagar ficam no ⋮. Renomear ou tirar acompanha movimentos e recorrentes.
   ========================================================= */

import { catList } from '../../core/categories.js';
import { colorVar } from '../../core/colors.js';
import { SUPPORT_CAT } from '../../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { iconChevronRight, iconPlus } from '../../shared/icons.js';
import { openSheet } from '../../shared/sheet.js';
import { catDotHtml, subIconHtml } from '../../shared/widgets.js';

export const isSupport = (c) => c.type === 'expense' && c.name === SUPPORT_CAT;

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
