/* =========================================================
   views/topbar.js — Cabeçalho com título grande (estilo iOS): ‹ voltar (para ecrãs do menu "Mais"),
   título, ação de adicionar do ecrã e avatar do perfil. O saldo total vive no herói do Início.
   ========================================================= */

import { MORE_TABS, PAGE_META } from '../core/constants.js';
import { amountsHidden } from '../core/format.js';
import { iconChevronLeft, iconEye, iconEyeOff, iconPlus } from '../core/icons.js';
import { STATE, UI } from '../core/state.js';
import { avatarHtml } from '../ui/widgets.js';

function todayKicker() {
  const s = new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function renderTopbar() {
  const topbar = document.getElementById('topbar');
  const profile = STATE.profile || {};
  const meta = PAGE_META[UI.tab] || PAGE_META.dashboard;
  const isHome = UI.tab === 'dashboard';
  const firstName = (profile.name || '').trim().split(/\s+/)[0];
  const title = isHome && firstName ? `Olá, ${firstName}` : meta.title;
  const back = MORE_TABS.includes(UI.tab)
    ? `<button type="button" class="topbar__back" data-action="nav" data-tab="mais" aria-label="Voltar ao menu Mais">${iconChevronLeft}</button>`
    : '';
  const add = meta.add
    ? `<button type="button" class="topbar__add" data-action="${meta.add.action}">${iconPlus}${meta.add.label}</button>`
    : '';
  // Título pequeno da barra compacta (aparece ao fazer scroll — ver main.js).
  const compact = document.getElementById('navcompact');
  if (compact) compact.textContent = isHome ? 'Início' : meta.title;
  topbar.innerHTML = `
    <div class="topbar__row">
      <div class="topbar__lead">
        ${back}
        <div class="topbar__heading">
          ${isHome ? `<div class="topbar__kicker">${todayKicker()}</div>` : ''}
          <h1 class="topbar__title">${title}</h1>
        </div>
      </div>
      <div class="topbar__actions">
        ${isHome ? `<button type="button" class="topbar__eye" data-action="toggle-privacy" aria-label="${amountsHidden() ? 'Mostrar valores' : 'Esconder valores'}">${amountsHidden() ? iconEyeOff : iconEye}</button>` : ''}
        ${add}
        ${back ? '' : `<button type="button" class="topbar__avatar" data-action="open-profile-sheet" aria-label="Perfil">
          ${avatarHtml(profile.photo, profile.name, 'avatar--sm')}
        </button>`}
      </div>
    </div>
  `;
}
