/* =========================================================
   views/nav.js — Navegação principal: barra lateral, barra inferior, troca de separador e menu "mais".
   ========================================================= */

import { MORE_TABS, NAV_ITEMS, THEME_LABELS } from '../core/constants.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { iconChart, iconRepeat, iconWallet, iconChevronRight, iconDownload, iconHandshake, iconLock, iconMoon, iconSun, iconTag, iconTarget, iconTrash, iconTrend, iconUpload, iconUsers } from '../core/icons.js';
import { STATE, UI } from '../core/state.js';
import { render } from '../router.js';
import { openSheet } from '../ui/sheet.js';
import { avatarHtml } from '../ui/widgets.js';
import { backupLabel } from '../data-io.js';

export function renderBottomNav() {
  const nav = qs('#bottomnav');
  nav.innerHTML = NAV_ITEMS.map((item) => {
    if (item.center) {
      return `<button class="bottomnav__add" data-action="open-tx-sheet" aria-label="Novo lançamento"><span>${item.icon}</span></button>`;
    }
    const active = UI.tab === item.id || (item.id === 'mais' && MORE_TABS.includes(UI.tab));
    return `
    <button class="bottomnav__item ${active ? 'active' : ''}" data-action="nav" data-tab="${item.id}" ${active ? 'aria-current="page"' : ''}>
      ${item.icon}
      <span>${item.label}</span>
    </button>`;
  }).join('');
}

export function setTab(tab) {
  if (tab === 'mais') { openMoreSheet(); return; }
  UI.tab = tab;
  location.hash = '#/' + tab;
  render();
  window.scrollTo(0, 0);
}

/** Cor de cada azulejo do menu (como nas Definições do iOS): ajuda a reconhecer a opção sem ler. */
const TILE = {
  bi: '#5b8def', wallet: '#3fae7a', repeat: '#d9822b', debt: '#d4a93b', people: '#8d6ad6', invest: '#2fa7a0', goal: '#e05f74',
  theme: '#6f7785', tag: '#c9832f', lock: '#5d6470', backup: '#3b82c4', restore: '#3b82c4'
};

function moreRow(iconSvg, label, dataAttrs, meta, tone) {
  const attrs = Object.entries(dataAttrs).map(([k, v]) => `data-${k}="${v}"`).join(' ');
  const tile = tone ? ` style="--tile:${TILE[tone]};--tile-ink:#fff"` : '';
  return `
    <button type="button" class="menu-row" ${attrs}>
      <span class="menu-row__icon"${tile}>${iconSvg}</span>
      <span class="menu-row__label">${label}</span>
      ${meta ? `<span class="menu-row__meta">${meta}</span>` : ''}
      ${iconChevronRight}
    </button>
  `;
}

function openMoreSheet() {
  const profile = STATE.profile || {};
  const body = el(`
    <div class="stack">
      <button type="button" class="profile-card" data-action="open-profile-sheet">
        ${avatarHtml(profile.photo, profile.name, 'avatar--md')}
        <div class="profile-card__body">
          <strong>${profile.name ? escapeHtml(profile.name) : 'Adicionar o teu nome'}</strong>
          <span>Editar perfil</span>
        </div>
        ${iconChevronRight}
      </button>

      <div class="menu-group">
        <p class="menu-group__title">Navegação</p>
        <div class="menu-list">
          ${moreRow(iconChart, 'Análises', { action: 'nav-more', tab: 'bi' }, '', 'bi')}
          ${moreRow(iconWallet, 'Contas & carteiras', { action: 'open-accounts-sheet' }, String(STATE.accounts.length), 'wallet')}
          ${moreRow(iconRepeat, 'Contas fixas e recorrentes', { action: 'nav-more', tab: 'contas' }, STATE.recurring.length ? String(STATE.recurring.length) : '', 'repeat')}
          ${moreRow(iconHandshake, 'Dívidas & Kilapes', { action: 'nav-more', tab: 'dividas' }, '', 'debt')}
          ${moreRow(iconUsers, 'Pessoas', { action: 'open-people-sheet' }, STATE.people.length ? String(STATE.people.length) : '', 'people')}
          ${moreRow(iconTrend, 'Investimentos', { action: 'nav-more', tab: 'investimentos' }, '', 'invest')}
          ${moreRow(iconTarget, 'Metas', { action: 'nav-more', tab: 'metas' }, '', 'goal')}
        </div>
      </div>

      <div class="menu-group">
        <p class="menu-group__title">Preferências</p>
        <div class="menu-list">
          ${moreRow(UI.themeResolved === 'light' ? iconSun : iconMoon, 'Aparência', { action: 'open-theme-sheet' }, THEME_LABELS[UI.themePref] || '', 'theme')}
          ${moreRow(iconTag, 'Categorias', { action: 'open-categories-sheet' }, '', 'tag')}
          ${moreRow(iconLock, 'Segurança', { action: 'open-security-sheet' }, STATE.security ? 'PIN ativo' : '', 'lock')}
        </div>
      </div>

      <div class="menu-group">
        <p class="menu-group__title">Dados</p>
        <div class="menu-list">
          ${moreRow(iconDownload, 'Cópia de segurança', { action: 'export-data' }, backupLabel(), 'backup')}
          ${moreRow(iconUpload, 'Restaurar cópia', { action: 'trigger-import' }, '', 'restore')}
          <button type="button" class="menu-row hidden" id="installBtn" data-action="install-app">
            <span class="menu-row__icon">${iconDownload}</span>
            <span class="menu-row__label">Instalar aplicativo</span>
            ${iconChevronRight}
          </button>
        </div>
        <input type="file" id="importInput" accept="application/json" class="hidden">
      </div>

      <div class="menu-group">
        <div class="menu-list">
          <button type="button" class="menu-row danger" data-action="wipe-data">
            <span class="menu-row__icon">${iconTrash}</span>
            <span class="menu-row__label">Apagar todos os dados</span>
          </button>
        </div>
      </div>
    </div>
  `);
  openSheet('Mais opções', body);
  if (window.deferredInstallPrompt) qs('#installBtn', body).classList.remove('hidden');
}
