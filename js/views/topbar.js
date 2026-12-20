/* =========================================================
   views/topbar.js — Cabeçalho com título grande (estilo iOS). Só o Início tem o avatar (à direita: abre os Ajustes);
   nos restantes ecrãs só há o título para trabalhar com foco; a ação principal fica no botão flutuante (fab.js).
   Os Ajustes e as páginas de detalhe têm ‹ voltar.
   ========================================================= */

import { MENU_TABS, PAGE_META } from '../core/constants.js';
import { escapeHtml } from '../core/dom.js';
import { iconChevronLeft, iconMoreDots, iconSearch, iconUserPlus } from '../core/icons.js';
import { STATE, UI } from '../core/state.js';
import { personById } from '../core/people.js';
import { goalById, potById } from '../core/savings.js';
import { productName } from '../core/products.js';
import { avatarHtml } from '../ui/widgets.js';

function todayKicker() {
  const s = new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function renderTopbar() {
  const topbar = document.getElementById('topbar');
  const profile = STATE.profile || {};
  // Página de detalhe (pessoa, meta ou aplicação): título = nome, voltar = lista.
  const detail = UI.tab === 'pessoas' && UI.personId ? personById(UI.personId)
    : UI.tab === 'futuro' && UI.goalId ? goalById(UI.goalId)
      : UI.tab === 'futuro' && UI.potId ? potById(UI.potId) : null;
  const searching = UI.tab === 'transacoes' && UI.txSearch;
  const biCat = UI.tab === 'analises' && UI.biCat;
  const budgetCat = UI.tab === 'orcamento' && UI.budgetCat;
  const recRule = UI.tab === 'recorrentes' && UI.recRule ? STATE.recurring.find((r) => r.id === UI.recRule) : null;
  const recName = recRule ? recRule.description || recRule.category : '';
  const meta = detail ? { title: escapeHtml(detail.name) } : searching ? { title: 'Pesquisa' } : biCat ? { title: escapeHtml(UI.biProduct ? productName(UI.biProduct) : UI.biCat) } : budgetCat ? { title: escapeHtml(UI.budgetCat) } : recRule ? { title: escapeHtml(recName) } : PAGE_META[UI.tab] || PAGE_META.dashboard;
  const isHome = UI.tab === 'dashboard';
  const firstName = (profile.name || '').trim().split(/\s+/)[0];
  const title = isHome && firstName ? `Olá, ${escapeHtml(firstName)}` : meta.title;
  // Esquerda: ‹ voltar nas páginas de detalhe (→ lista) e nos Ajustes (→ Início).
  const lead = isHome
    ? ''
    : detail && UI.potId && detail.goalId && goalById(detail.goalId)
      // Aplicação ligada a uma meta: voltar leva à meta (de onde normalmente se chega).
      ? `<button type="button" class="topbar__back" data-action="open-goal" data-id="${detail.goalId}" aria-label="Voltar à meta">${iconChevronLeft}</button>`
    : searching
      ? `<button type="button" class="topbar__back" data-action="tx-search-close" aria-label="Voltar a Movimentos">${iconChevronLeft}</button>`
    : budgetCat
      ? `<button type="button" class="topbar__back" data-action="budget-cat-close" aria-label="Voltar ao Orçamento">${iconChevronLeft}</button>`
    : biCat
      ? `<button type="button" class="topbar__back" data-action="bi-cat-close" aria-label="${UI.biProduct ? `Voltar a ${escapeHtml(UI.biCat)}` : 'Voltar às Análises'}">${iconChevronLeft}</button>`
    : recRule
      ? `<button type="button" class="topbar__back" data-action="rec-close" aria-label="Voltar às Recorrentes">${iconChevronLeft}</button>`
    : detail
      ? `<button type="button" class="topbar__back" data-action="nav-more" data-tab="${UI.tab}" aria-label="Voltar a ${PAGE_META[UI.tab].title}">${iconChevronLeft}</button>`
      : MENU_TABS.includes(UI.tab)
        ? `<button type="button" class="topbar__back" data-action="nav" data-tab="dashboard" aria-label="Voltar ao Início">${iconChevronLeft}</button>`
        : '';
  // Título pequeno da barra compacta (aparece ao fazer scroll — ver main.js) e do separador do navegador.
  const plain = isHome ? 'Início' : detail ? detail.name : biCat ? (UI.biProduct ? productName(UI.biProduct) : UI.biCat) : budgetCat ? UI.budgetCat : recRule ? recName : meta.title;
  const compact = document.getElementById('navcompact');
  if (compact) compact.textContent = plain;
  document.title = `${plain} · Nubolso`;
  topbar.classList.toggle('topbar--home', isHome);
  topbar.innerHTML = `
    <div class="topbar__row">
      <div class="topbar__lead">
        ${lead}
        <div class="topbar__heading">
          ${isHome ? `<div class="topbar__kicker">${todayKicker()}</div>` : ''}
          <h1 class="topbar__title" tabindex="-1">${title}</h1>
        </div>
      </div>
      <div class="topbar__actions">
        ${UI.tab === 'transacoes' && !searching ? `<button type="button" class="topbar__eye" data-action="tx-search" aria-label="Pesquisar movimentos">${iconSearch}</button>` : ''}
        ${UI.tab === 'pessoas' && !detail && STATE.people.length ? `<button type="button" class="topbar__eye" data-action="pp-new-person" aria-label="Adicionar pessoa">${iconUserPlus}</button>` : ''}
        ${UI.tab === 'pessoas' && detail ? `<button type="button" class="topbar__eye" data-action="pp-menu" data-id="${detail.id}" aria-label="Mais opções de ${escapeHtml(detail.name)}">${iconMoreDots}</button>` : ''}
        ${isHome ? `<button type="button" class="topbar__avatar" data-action="nav" data-tab="ajustes" aria-label="Ajustes">${avatarHtml(profile.photo, profile.name, 'avatar--sm')}</button>` : ''}
      </div>
    </div>
  `;
}
