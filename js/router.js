/* =========================================================
   router.js — Router baseado no hash da URL: decide o separador ativo e orquestra a renderização de cada vista.
   ========================================================= */

import { NAV_ITEMS } from './core/constants.js';
import { qs } from './core/dom.js';
import { UI } from './core/state.js';
import { renderBI } from './views/bi.js';
import { renderBills } from './views/bills.js';
import { renderBudget } from './views/budget.js';
import { renderDashboard } from './views/dashboard.js';
import { renderFab } from './views/fab.js';
import { renderBottomNav, renderSettings } from './views/nav.js';
import { renderPeople } from './views/people.js';
import { renderFuture } from './views/savings.js';
import { renderTopbar } from './views/topbar.js';
import { renderTransactions } from './views/transactions.js';

const VIEWS = {
  dashboard: renderDashboard,
  transacoes: renderTransactions,
  analises: renderBI,
  orcamento: renderBudget,
  recorrentes: renderBills,
  pessoas: renderPeople,
  futuro: renderFuture,
  ajustes: renderSettings
};

let lastTab = null;

/** Dentro de uma página de detalhe (categoria, recorrente, pesquisa) a escolha de nível sai: o ‹ voltar chega. */
const inDetail = () => UI.txSearch || UI.biCat || UI.budgetCat || UI.recRule;

/** A escolha no topo de Movimentos (Lista | Análises) e de Plano (Orçamento | Recorrentes). */
function subTabsHtml() {
  const item = NAV_ITEMS.find((n) => n.subs && n.tabs.includes(UI.tab));
  if (!item || inDetail()) return '';
  return `<div class="segmented tab-seg" role="tablist" aria-label="${item.label}">${item.tabs.map((tab, i) => {
    const on = tab === UI.tab;
    return `<button type="button" role="tab" class="${on ? 'active' : ''}" aria-selected="${on}" data-action="nav" data-tab="${tab}">${item.subs[i]}</button>`;
  }).join('')}</div>`;
}

export function render() {
  renderTopbar();
  renderBottomNav();
  const main = qs('#main');
  main.innerHTML = subTabsHtml();
  // Ao mudar de ecrã, o conteúdo entra com uma subida suave; ao re-renderizar o mesmo ecrã, não.
  const viewKey = UI.tab + '/' + (UI.personId || UI.goalId || UI.potId || '');
  main.classList.toggle('view-enter', viewKey !== lastTab);
  lastTab = viewKey;
  (VIEWS[UI.tab] || renderDashboard)(main);
  renderFab();
}

export function routeFromHash() {
  const [h, sub, sub2] = location.hash.replace('#/', '').split('/');
  UI.tab = VIEWS[h] ? h : 'dashboard';
  UI.personId = UI.tab === 'pessoas' && sub ? decodeURIComponent(sub) : null;
  // Futuro: #/futuro/meta/<id> (meta) ou #/futuro/<id> (aplicação).
  const fut = UI.tab === 'futuro' && sub;
  UI.goalId = fut && sub === 'meta' && sub2 ? decodeURIComponent(sub2) : null;
  UI.potId = fut && sub !== 'meta' ? decodeURIComponent(sub) : null;
}
