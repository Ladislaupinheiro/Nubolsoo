/* =========================================================
   features/analises/actions.js — O que os botões das Análises e do plano (os limites) fazem.
   ========================================================= */

import { catList } from '../../core/categories.js';
import { shiftMonth } from '../../core/dates.js';
import { subKey } from '../../core/ledger.js';
import { emptyFilter, UI } from '../../core/state.js';
import { render, setTab } from '../../shared/navigate.js';
import { openCatMenu } from './category.js';
import { openFlowSheet } from './flow.js';
import { openBudgetPlanSheet, openCatsSheet, openLimitSheet } from './limits.js';
import { openRestCatsSheet } from './where.js';

/** Muda o que se vê e mostra-o desde o topo (abrir ou fechar uma página de detalhe). */
const page = (change) => { Object.assign(UI, change); render(); window.scrollTo(0, 0); };
const show = (change) => { Object.assign(UI, change); render(); };
/** O plano de que mês (data-month): o que se está a ver, ou o seguinte, para planear à frente. */
const planMonth = (t) => { if (t.dataset.month) UI.budgetMonth = t.dataset.month; };

/** Os movimentos de uma categoria, em Movimentos. */
function openCatMovements(t) {
  const { cat, month, sub } = t.dataset;
  // Uma categoria como "Outros" existe nas saídas e nas entradas: aqui contam só as saídas.
  const both = catList('income').some((c) => c.name === cat);
  setTab('transacoes', {
    txAccount: null, txMonth: month,
    txFilter: { ...emptyFilter(), types: both ? ['expense'] : [], cats: [cat], subs: sub !== undefined ? [subKey(cat, sub)] : [] }
  });
}

export const actions = {
  'bi-section': (t) => show({ biSection: t.dataset.value }),
  'bi-flow': (t) => openFlowSheet(t.dataset.month),
  'bi-month-prev': () => show({ biMonth: shiftMonth(UI.biMonth, -1) }),
  'bi-month-next': () => show({ biMonth: shiftMonth(UI.biMonth, 1) }),
  'bi-year-prev': () => show({ biYear: UI.biYear - 1 }),
  'bi-year-next': () => show({ biYear: UI.biYear + 1 }),
  // Uma categoria: abre por cima das Análises (voltar = ‹ no topo); o mês é o de onde se tocou.
  'bi-cat': (t) => page({ biCat: t.dataset.cat, biMonth: t.dataset.month || UI.biMonth }),
  'bi-cat-close': () => page(UI.biProduct ? { biProduct: null } : { biCat: null }),
  'bi-product': (t) => page({ biProduct: t.dataset.key }),
  'bi-cat-tx': openCatMovements,
  'bi-cat-plan': (t) => openLimitSheet(t.dataset.cat), // o limite da categoria (o antigo Orçamento)
  'bi-cat-menu': (t) => openCatMenu(t.dataset.cat),
  'bi-cats-more': (t) => openRestCatsSheet(t.dataset.month),

  'budget-plan': (t) => { planMonth(t); openBudgetPlanSheet(t.dataset.fill); },
  'budget-cats': (t) => { planMonth(t); openCatsSheet(); },
  // Uma categoria do plano: abre a página dela, no mês que se está a ver.
  'budget-cat': (t) => page({ biCat: t.dataset.cat, biProduct: null }),
  'budget-cat-close': () => page({ biCat: null, biProduct: null })
};
