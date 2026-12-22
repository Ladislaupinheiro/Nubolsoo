/* =========================================================
   app/router.js — A morada (#/ecrã/…) diz que ecrã se mostra; desenha-o com o cabeçalho, a barra e o +.
   ========================================================= */

import { closeDetails, UI } from '../core/state.js';
import { qs, reportProblem } from '../shared/dom.js';
import { setDraw } from '../shared/navigate.js';
import { MENU_TABS, NAV_ITEMS } from '../shared/screens.js';
import { renderBottomNav } from './bottomnav.js';
import { renderFab } from './fab.js';
import { SCREENS } from './features.js';
import { renderTopbar } from './topbar.js';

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

/** O que está aberto por cima da lista (uma pessoa, uma categoria, a pesquisa…): aí a escolha de nível sai, o ‹ voltar chega. */
const detailOf = (screen) => (screen.detail && screen.detail()) || '';

/** A escolha no topo de Movimentos (Lista | Análises) e de Plano (Orçamento | Recorrentes). */
function subTabsHtml(detail) {
  const item = NAV_ITEMS.find((n) => n.subs && n.tabs.includes(UI.tab));
  if (!item || detail) return '';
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

/** Desenha uma parte do ecrã; devolve false se falhou. */
function drew(fn) {
  try { fn(); return true; } catch (err) { reportProblem(err); return false; }
}

function draw() {
  fromPlan();
  const screen = SCREENS[UI.tab] || SCREENS.dashboard;
  const detail = detailOf(screen);
  const head = drew(renderTopbar);
  if (!head) qs('#topbar').innerHTML = '';
  renderBottomNav();
  const main = qs('#main');
  main.innerHTML = subTabsHtml(detail);
  // Só um ecrã novo entra com movimento: um separador sobe, um detalhe vem da direita e voltar vem da esquerda.
  const view = `${UI.tab}/${detail}`;
  const depth = (MENU_TABS.includes(UI.tab) ? 1 : 0) + (detail ? 1 : 0);
  const changed = view !== lastView;
  main.className = !changed ? '' : depth > lastDepth ? 'view-enter view-enter--in' : depth < lastDepth ? 'view-enter view-enter--back' : 'view-enter';
  const first = lastView === null;
  lastView = view;
  lastDepth = depth;
  drawn.hash = location.hash;
  if (!head || !drew(() => screen.render(main))) main.innerHTML = subTabsHtml(detail) + BROKEN;
  drew(() => renderFab(screen.fab ? screen.fab() : null));
  return changed && !first;
}

export function routeFromHash() {
  const [h, ...parts] = location.hash.replace('#/', '').split('/');
  closeDetails();
  UI.tab = SCREENS[h] || h === 'orcamento' ? h : 'dashboard'; // orcamento: draw() leva às Análises
  const { route } = SCREENS[UI.tab] || {};
  if (route && parts[0]) route(...parts);
}

setDraw(draw);
