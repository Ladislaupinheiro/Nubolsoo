/* =========================================================
   router.js — Router baseado no hash da URL: decide o separador ativo e orquestra a renderização de cada vista.
   ========================================================= */

import { qs } from './core/dom.js';
import { UI } from './core/state.js';
import { renderBI } from './views/bi.js';
import { renderBills } from './views/bills.js';
import { renderBudget } from './views/budget.js';
import { renderDashboard } from './views/dashboard.js';
import { renderFab } from './views/fab.js';
import { renderKilapes } from './views/kilapes.js';
import { renderBottomNav } from './views/nav.js';
import { renderSavings } from './views/savings.js';
import { renderTopbar } from './views/topbar.js';
import { renderTransactions } from './views/transactions.js';

let lastTab = null;

export function render() {
  renderTopbar();
  renderBottomNav();
  renderFab();
  const main = qs('#main');
  main.innerHTML = '';
  // Ao mudar de ecrã, o conteúdo entra com uma subida suave; ao re-renderizar o mesmo ecrã, não.
  const viewKey = UI.tab + '/' + (UI.kilapePerson || UI.potId || '');
  main.classList.toggle('view-enter', viewKey !== lastTab);
  lastTab = viewKey;

  switch (UI.tab) {
    case 'dashboard': renderDashboard(main); break;
    case 'transacoes': renderTransactions(main); break;
    case 'orcamento': renderBudget(main); break;
    case 'contas': renderBills(main); break;
    case 'kilapes': renderKilapes(main); break;
    case 'poupanca': renderSavings(main); break;
    case 'bi': renderBI(main); break;
    default: renderDashboard(main);
  }
}

export function routeFromHash() {
  const [h, sub] = location.hash.replace('#/', '').split('/');
  const valid = ['dashboard', 'transacoes', 'orcamento', 'contas', 'kilapes', 'poupanca', 'bi'];
  UI.tab = valid.includes(h) ? h : 'dashboard';
  UI.kilapePerson = UI.tab === 'kilapes' && sub ? decodeURIComponent(sub) : null;
  UI.potId = UI.tab === 'poupanca' && sub ? decodeURIComponent(sub) : null;
}
