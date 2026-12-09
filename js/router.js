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
import { renderBottomNav, renderSidebar } from './views/nav.js';
import { renderTopbar } from './views/topbar.js';
import { renderTransactions } from './views/transactions.js';

export function render() {
  renderTopbar();
  renderBottomNav();
  renderSidebar();
  const main = qs('#main');
  main.innerHTML = '';
  const fab = qs('#fab'); // botão flutuante substituído pelo separador central + ação no cabeçalho
  fab.hidden = true;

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
  if (h === 'relatorios') { UI.tab = 'bi'; return; } // alias antigo — Relatórios migrou para o BI
  const valid = ['dashboard', 'transacoes', 'orcamento', 'metas', 'contas', 'dividas', 'investimentos', 'bi'];
  UI.tab = valid.includes(h) ? h : 'dashboard';
}
