/* =========================================================
   views/topbar.js — Cabeçalho com título grande (estilo iOS). Só o Início tem o avatar (à direita: abre os Ajustes);
   nos restantes ecrãs só há o título para trabalhar com foco; a ação principal fica no botão flutuante (fab.js).
   Os Ajustes e as páginas de detalhe têm ‹ voltar.
   ========================================================= */

import { MENU_TABS, PAGE_META, SET_PAGES } from '../core/constants.js';
import { escapeHtml } from '../core/dom.js';
import { iconChevronLeft, iconMoreDots, iconSearch, iconUserPlus } from '../core/icons.js';
import { STATE, UI } from '../core/state.js';
import { personById } from '../core/people.js';
import { goalById, potById } from '../core/savings.js';
import { productName } from '../core/products.js';
import { avatarHtml } from '../ui/widgets.js';
import { setValuesHidden, valuesHidden } from '../core/look.js';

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
  const recRule = UI.tab === 'recorrentes' && UI.recRule ? STATE.recurring.find((r) => r.id === UI.recRule) : null;
  const recName = recRule ? recRule.description || recRule.category : '';
  const setPage = UI.tab === 'ajustes' && UI.setPage ? SET_PAGES[UI.setPage] : null; // Ajustes › Aparência, O teu Início, Os teus dados
  const meta = detail ? { title: escapeHtml(detail.name) } : searching ? { title: 'Pesquisa' } : biCat ? { title: escapeHtml(UI.biProduct ? productName(UI.biProduct) : UI.biCat) } : recRule ? { title: escapeHtml(recName) } : setPage ? { title: setPage } : PAGE_META[UI.tab] || PAGE_META.dashboard;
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
    : biCat
      ? `<button type="button" class="topbar__back" data-action="bi-cat-close" aria-label="${UI.biProduct ? `Voltar a ${escapeHtml(UI.biCat)}` : 'Voltar às Análises'}">${iconChevronLeft}</button>`
    : recRule
      ? `<button type="button" class="topbar__back" data-action="rec-close" aria-label="Voltar às Recorrentes">${iconChevronLeft}</button>`
    : detail
      ? `<button type="button" class="topbar__back" data-action="nav-more" data-tab="${UI.tab}" aria-label="Voltar a ${PAGE_META[UI.tab].title}">${iconChevronLeft}</button>`
      : setPage
        ? `<button type="button" class="topbar__back" data-action="nav" data-tab="ajustes" aria-label="Voltar aos Ajustes">${iconChevronLeft}</button>`
      : MENU_TABS.includes(UI.tab)
        ? `<button type="button" class="topbar__back" data-action="nav" data-tab="dashboard" aria-label="Voltar ao Início">${iconChevronLeft}</button>`
        : '';
  // Título pequeno da barra compacta (aparece ao fazer scroll — ver main.js) e do separador do navegador.
  const plain = isHome ? 'Início' : detail ? detail.name : biCat ? (UI.biProduct ? productName(UI.biProduct) : UI.biCat) : recRule ? recName : meta.title;
  const compact = document.getElementById('navcompact');
  if (compact) compact.textContent = plain;
  document.title = `${plain} · Nubolso`;
  topbar.classList.toggle('topbar--home', isHome);
  topbar.innerHTML = `
    <div class="topbar__row">
      <div class="topbar__lead">
        ${lead}
        <div class="topbar__heading">
          ${isHome ? `<div class="topbar__kicker">${todayKicker()}</div>` : biCat ? `<div class="topbar__kicker">${UI.biProduct ? escapeHtml(UI.biCat) : 'Categoria'}</div>` : ''}
          <h1 class="topbar__title" tabindex="-1">${title}</h1>
        </div>
      </div>
      <div class="topbar__actions">
        ${UI.tab === 'transacoes' && !searching ? `<button type="button" class="topbar__btn" data-action="tx-search" aria-label="Pesquisar movimentos">${iconSearch}</button>` : ''}
        ${UI.tab === 'pessoas' && !detail && STATE.people.length ? `<button type="button" class="topbar__btn" data-action="pp-new-person" aria-label="Adicionar pessoa">${iconUserPlus}</button>` : ''}
        ${UI.tab === 'pessoas' && detail ? `<button type="button" class="topbar__btn" data-action="pp-menu" data-id="${detail.id}" aria-label="Mais opções de ${escapeHtml(detail.name)}">${iconMoreDots}</button>` : ''}
        ${UI.tab === 'futuro' && detail ? `<button type="button" class="topbar__btn" data-action="sv-menu" data-kind="${UI.goalId ? 'goal' : 'pot'}" data-id="${detail.id}" aria-label="Mais opções de ${escapeHtml(detail.name)}">${iconMoreDots}</button>` : ''}
        ${biCat && !UI.biProduct ? `<button type="button" class="topbar__btn" data-action="bi-cat-menu" data-cat="${escapeHtml(UI.biCat)}" aria-label="Mais opções de ${escapeHtml(UI.biCat)}">${iconMoreDots}</button>` : ''}
        ${isHome ? eyeHtml() : ''}
        ${isHome ? `<button type="button" class="topbar__avatar" data-action="nav" data-tab="ajustes" aria-label="Ajustes">${avatarHtml(profile.photo, profile.name, 'avatar--sm')}</button>` : ''}
      </div>
    </div>
  `;
  const eye = topbar.querySelector('.topbar__eye');
  if (eye) eye.addEventListener('click', () => {
    setValuesHidden(!valuesHidden());
    // Muda só o botão (o foco fica onde estava).
    const hidden = valuesHidden();
    eye.setAttribute('aria-pressed', String(hidden));
    eye.setAttribute('aria-label', hidden ? 'Mostrar valores' : 'Esconder valores');
    eye.innerHTML = hidden ? ICON_EYE_OFF : ICON_EYE;
  });
}

/* O olho do Início: esconde (desfoca) os valores para quem está ao lado, e mostra-os outra vez. */
const ICON_EYE = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_EYE_OFF = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.6 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 5.4-1.7"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
function eyeHtml() {
  const hidden = valuesHidden();
  return `<button type="button" class="topbar__eye" aria-pressed="${hidden}" aria-label="${hidden ? 'Mostrar valores' : 'Esconder valores'}">${hidden ? ICON_EYE_OFF : ICON_EYE}</button>`;
}
