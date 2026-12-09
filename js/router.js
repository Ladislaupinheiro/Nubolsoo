/* =========================================================
   router.js — Router baseado no hash da URL: decide o separador ativo e orquestra a renderização de cada vista.
   ========================================================= */

import { qs } from './core/dom.js';
import { UI } from './core/state.js';
import { renderBI } from './views/bi.js';
import { renderBills } from './views/bills.js';
import { renderBudget } from './views/budget.js';
import { renderDashboard } from './views/dashboard.js';
import { renderDebts } from './views/debts.js';
import { renderGoals } from './views/goals.js';
import { renderInvestments } from './views/investments.js';
import { renderBottomNav } from './views/nav.js';
import { renderTopbar } from './views/topbar.js';
import { renderTransactions } from './views/transactions.js';

let lastTab = null;

export function render() {
  renderTopbar();
  renderBottomNav();
  const main = qs('#main');
  main.innerHTML = '';
  // Ao mudar de ecrã, o conteúdo entra com uma subida suave; ao re-renderizar o mesmo ecrã, não.
  main.classList.toggle('view-enter', UI.tab !== lastTab);
  lastTab = UI.tab;

  switch (UI.tab) {
    case 'dashboard': renderDashboard(main); break;
    case 'transacoes': renderTransactions(main); break;
    case 'orcamento': renderBudget(main); break;
    case 'metas': renderGoals(main); break;
    case 'contas': renderBills(main); break;
    case 'dividas': renderDebts(main); break;
    case 'investimentos': renderInvestments(main); break;
    case 'bi': renderBI(main); break;
    default: renderDashboard(main);
  }
}

export function routeFromHash() {
  const h = location.hash.replace('#/', '');
  const valid = ['dashboard', 'transacoes', 'orcamento', 'metas', 'contas', 'dividas', 'investimentos', 'bi'];
  UI.tab = valid.includes(h) ? h : 'dashboard';
}
