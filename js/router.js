/* =========================================================
   router.js — Router baseado no hash da URL: decide o separador ativo e orquestra a renderização de cada vista.
   ========================================================= */

import { MENU_TABS, NAV_ITEMS, SET_PAGES } from './core/constants.js';
import { qs, reportProblem } from './core/dom.js';
import { UI, closeDetails } from './core/state.js';
import { keepFocus } from './ui/a11y.js';
import { renderBI } from './views/bi.js';
import { renderBills } from './views/bills.js';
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
  recorrentes: renderBills,
  pessoas: renderPeople,
  futuro: renderFuture,
  ajustes: renderSettings
};

/* O ecrã e a sua profundidade (0 = separador, 1 = detalhe) no último desenho: decidem como o próximo entra. */
let lastView = null;
let lastDepth = 0;
/** A morada já desenhada: quem muda de ecrã desenha logo, e o hashchange que vem a seguir não repete o trabalho. */
export const drawn = { hash: null };

/* Um ecrã que falhe a desenhar diz-o e deixa sair dali, em vez de ficar em branco. */
const BROKEN = `
  <section class="card" role="alert">
    <p class="display">Este ecrã não abriu</p>
    <p class="card-note">Os teus dados estão guardados. Vai ao Início ou fecha e abre o Nubolso; por segurança, podes fazer uma cópia.</p>
    <div class="stack-sm">
      <button type="button" class="btn btn-accent btn-block" data-action="nav" data-tab="dashboard">Ir para o Início</button>
      <button type="button" class="btn btn-block" data-action="export-data">Fazer uma cópia de segurança</button>
    </div>
  </section>`;

/** Dentro de uma página de detalhe (categoria, recorrente, pesquisa) a escolha de nível sai: o ‹ voltar chega. */
const inDetail = () => UI.txSearch || UI.biCat || UI.budgetCat || UI.recRule || UI.setPage;

/** A escolha no topo de Movimentos (Lista | Análises) e de Plano (Orçamento | Recorrentes). */
function subTabsHtml() {
  const item = NAV_ITEMS.find((n) => n.subs && n.tabs.includes(UI.tab));
  if (!item || inDetail()) return '';
  return `<div class="segmented tab-seg" role="tablist" aria-label="${item.label}">${item.tabs.map((tab, i) => {
    const on = tab === UI.tab;
    return `<button type="button" role="tab" class="${on ? 'active' : ''}" aria-selected="${on}" data-action="nav" data-tab="${tab}">${item.subs[i]}</button>`;
  }).join('')}</div>`;
}

/** O Plano já não é um separador: #/orcamento (e quem lá ia) abre as Análises do mês; uma categoria do plano abre a página dela. */
function fromPlan() {
  if (UI.tab !== 'orcamento') return;
  UI.tab = 'analises';
  UI.biSection = 'mes';
  if (UI.budgetCat) { UI.biCat = UI.budgetCat; UI.biProduct = null; UI.budgetCat = null; }
  history.replaceState(history.state, '', '#/analises');
}

function draw() {
  fromPlan();
  renderTopbar();
  renderBottomNav();
  const main = qs('#main');
  main.innerHTML = subTabsHtml();
  // Só um ecrã novo entra com movimento: um separador sobe, um detalhe vem da direita e voltar vem da esquerda.
  const detail = UI.personId || UI.goalId || UI.potId || inDetail();
  const view = `${UI.tab}/${detail || ''}`;
  const depth = UI.setPage ? 2 : detail || MENU_TABS.includes(UI.tab) ? 1 : 0;
  const changed = view !== lastView;
  main.className = !changed ? '' : depth > lastDepth ? 'view-enter view-enter--in' : depth < lastDepth ? 'view-enter view-enter--back' : 'view-enter';
  const first = lastView === null;
  lastView = view;
  lastDepth = depth;
  drawn.hash = location.hash;
  try { (VIEWS[UI.tab] || renderDashboard)(main); } catch (err) { reportProblem(err); main.innerHTML = subTabsHtml() + BROKEN; }
  renderFab();
  return changed && !first;
}

/** Desenha o ecrã atual, sem perder o foco de quem usa o teclado ou um leitor de ecrã. */
export function render() { keepFocus(draw); }

export function routeFromHash() {
  const [h, sub, sub2] = location.hash.replace('#/', '').split('/');
  closeDetails();
  UI.tab = VIEWS[h] || h === 'orcamento' ? h : 'dashboard'; // orcamento: draw() leva às Análises
  if (UI.tab === 'pessoas' && sub) UI.personId = sub;
  // Futuro: #/futuro/meta/<id> (meta) ou #/futuro/<id> (aplicação).
  if (UI.tab === 'futuro' && sub === 'meta') UI.goalId = sub2 || null;
  else if (UI.tab === 'futuro' && sub) UI.potId = sub;
  // Ajustes: #/ajustes/aparencia, /inicio ou /dados.
  if (UI.tab === 'ajustes' && SET_PAGES[sub]) UI.setPage = sub;
}
