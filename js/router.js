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
import { renderFuture } from './views/savings.js';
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
  const viewKey = UI.tab + '/' + (UI.kilapePerson || UI.goalId || UI.potId || '');
  main.classList.toggle('view-enter', viewKey !== lastTab);
  lastTab = viewKey;

  switch (UI.tab) {
    case 'dashboard': renderDashboard(main); break;
    case 'transacoes': renderTransactions(main); break;
    case 'orcamento': renderBudget(main); break;
    case 'contas': renderBills(main); break;
    case 'kilapes': renderKilapes(main); break;
    case 'futuro': renderFuture(main); break;
    case 'bi': renderBI(main); break;
    default: renderDashboard(main);
  }
}

export function routeFromHash() {
  const [h, sub, sub2] = location.hash.replace('#/', '').split('/');
  const valid = ['dashboard', 'transacoes', 'orcamento', 'contas', 'kilapes', 'futuro', 'bi'];
  UI.tab = valid.includes(h) ? h : 'dashboard';
  UI.kilapePerson = UI.tab === 'kilapes' && sub ? decodeURIComponent(sub) : null;
  // Futuro: #/futuro/meta/<id> (meta) ou #/futuro/<id> (aplicação).
  const fut = UI.tab === 'futuro' && sub;
  UI.goalId = fut && sub === 'meta' && sub2 ? decodeURIComponent(sub2) : null;
  UI.potId = fut && sub !== 'meta' ? decodeURIComponent(sub) : null;
}
