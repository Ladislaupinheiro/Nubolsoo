/* =========================================================
   features/analises/index.js — Para onde vai o dinheiro (mês, ano, uma categoria) e o plano (o limite de cada categoria).
   ========================================================= */

import { productName } from '../../core/products.js';
import { UI } from '../../core/state.js';
import { escapeHtml } from '../../shared/dom.js';
import { iconMoreDots } from '../../shared/icons.js';
import { topButton } from '../../shared/screens.js';
import { actions } from './actions.js';
import { renderBI } from './analysis.js';

/** Numa categoria (ou num produto dela), o nome e ‹ voltar um nível. */
function top() {
  const cat = UI.biCat, product = UI.biProduct;
  if (!cat) return { title: 'Movimentos' };
  return {
    title: product ? productName(product) : cat,
    kicker: product ? cat : 'Categoria',
    back: { attrs: 'data-action="bi-cat-close"', label: product ? `Voltar a ${cat}` : 'Voltar às Análises' },
    actions: product ? '' : topButton(`data-action="bi-cat-menu" data-cat="${escapeHtml(cat)}"`, `Mais opções de ${cat}`, iconMoreDots)
  };
}

export const analises = {
  screens: { analises: { title: 'Movimentos', render: renderBI, detail: () => UI.biCat, top } },
  actions
};
