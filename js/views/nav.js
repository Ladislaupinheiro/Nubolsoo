/* =========================================================
   views/nav.js — Navegação: barra inferior (Início, Movimentos, Pessoas, Orçamento, Futuro),
   menu ☰ do canto superior direito (os outros ecrãs) e folha do perfil (definições e dados).
   ========================================================= */

import { NAV_ITEMS, THEME_LABELS } from '../core/constants.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { iconAlert, iconChart, iconRepeat, iconWallet, iconChevronRight, iconDownload, iconLock, iconMoon, iconSun, iconTag, iconHash, iconTrash, iconUpload } from '../core/icons.js';
import { STATE, UI } from '../core/state.js';
import { render } from '../router.js';
import { openSheet } from '../ui/sheet.js';
import { avatarHtml } from '../ui/widgets.js';
import { backupAgeDays, backupLabel } from '../data-io.js';

export function renderBottomNav() {
  const nav = qs('#bottomnav');
  nav.innerHTML = NAV_ITEMS.map((item) => {
    const active = UI.tab === item.id;
    return `
    <button class="bottomnav__item ${active ? 'active' : ''}" data-action="nav" data-tab="${item.id}" ${active ? 'aria-current="page"' : ''}>
      ${item.icon}
      <span>${item.label}</span>
    </button>`;
  }).join('');
}

export function setTab(tab) {
  closeTopMenu();
  UI.tab = tab;
  UI.personId = null;
  UI.potId = null;
  UI.goalId = null;
  UI.txSearch = false;
  UI.biCat = null;
  UI.recRule = null;
  UI.budgetCat = null;
  location.hash = '#/' + tab;
  render();
  window.scrollTo(0, 0);
}

/** Cor de cada azulejo (como nas Definições do iOS): ajuda a reconhecer a opção sem ler. */
const TILE = {
  bi: '#5b8def', wallet: '#3fae7a', repeat: '#d9822b', debt: '#d4a93b',
  theme: '#6f7785', tag: '#c9832f', hash: '#8a6fd1', lock: '#5d6470', backup: '#3b82c4', restore: '#3b82c4'
};

function menuRow(iconSvg, label, dataAttrs, meta, tone, end = iconChevronRight, extraClass = '') {
  const attrs = Object.entries(dataAttrs).map(([k, v]) => `data-${k}="${v}"`).join(' ');
  const tile = tone ? ` style="--tile:${TILE[tone]};--tile-ink:#fff"` : '';
  return `
    <button type="button" class="menu-row${extraClass}" ${attrs}>
      <span class="menu-row__icon"${tile}>${iconSvg}</span>
      <span class="menu-row__label">${label}</span>
      ${meta ? `<span class="menu-row__meta">${meta}</span>` : ''}
      ${end}
    </button>
  `;
}

/* ======================= Menu ☰ (canto superior direito) ======================= */

let topMenu = null;

function closeTopMenu() {
  if (!topMenu) return;
  const m = topMenu;
  topMenu = null;
  document.removeEventListener('keydown', onMenuKey);
  const btn = qs('.topbar__menu');
  if (btn) btn.setAttribute('aria-expanded', 'false');
  m.classList.add('is-closing');
  setTimeout(() => m.remove(), 140);
}

function onMenuKey(e) { if (e.key === 'Escape') closeTopMenu(); }

/** Abre/fecha o menu com os ecrãs que não estão na barra inferior. */
export function toggleTopMenu(btn) {
  if (topMenu) { closeTopMenu(); return; }
  const row = (iconSvg, label, tab, meta, tone) => menuRow(iconSvg, label, { action: 'nav', tab }, meta, tone);
  topMenu = el(`
    <div class="topmenu" role="dialog" aria-label="Menu">
      <div class="topmenu__scrim" data-menu-close></div>
      <div class="topmenu__panel menu-list" role="menu">
        ${row(iconChart, 'Análises', 'bi', '', 'bi')}
        ${row(iconRepeat, 'Recorrentes', 'contas', STATE.recurring.length ? String(STATE.recurring.length) : '', 'repeat')}
        ${menuRow(iconWallet, 'Contas & carteiras', { action: 'open-accounts-sheet' }, String(STATE.accounts.length), 'wallet', '')}
      </div>
    </div>`);
  const r = btn.getBoundingClientRect();
  const panel = qs('.topmenu__panel', topMenu);
  panel.style.top = `${Math.round(r.bottom + 8)}px`;
  panel.style.right = `${Math.max(12, Math.round(window.innerWidth - r.right))}px`;
  topMenu.addEventListener('click', (e) => {
    // A escolha é tratada pelo clique global (data-action); aqui só se fecha o menu.
    if (e.target.closest('[data-menu-close]') || e.target.closest('[data-action]')) closeTopMenu();
  });
  document.body.appendChild(topMenu);
  document.addEventListener('keydown', onMenuKey);
  btn.setAttribute('aria-expanded', 'true');
}

/* ======================= Perfil e definições (avatar, canto superior esquerdo) ======================= */

export function openSettingsSheet() {
  const profile = STATE.profile || {};
  // Cópia em falta ou com mais de 30 dias: aviso com ícone e palavra (os dados só existem neste aparelho).
  const age = backupAgeDays();
  const backupMeta = age === null || age > 30 ? `<b class="menu-row__warn">${iconAlert}${backupLabel()}</b>` : backupLabel();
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
        <p class="menu-group__title">Preferências</p>
        <div class="menu-list">
          ${menuRow(UI.themeResolved === 'light' ? iconSun : iconMoon, 'Aparência', { action: 'open-theme-sheet' }, THEME_LABELS[UI.themePref] || '', 'theme')}
          ${menuRow(iconTag, 'Categorias', { action: 'open-categories-sheet' }, '', 'tag')}
          ${menuRow(iconHash, 'Etiquetas', { action: 'open-tags-sheet' }, '', 'hash')}
          ${menuRow(iconLock, 'Segurança', { action: 'open-security-sheet' }, STATE.security ? 'PIN ativo' : '', 'lock')}
        </div>
      </div>

      <div class="menu-group">
        <p class="menu-group__title">Dados</p>
        <div class="menu-list">
          ${menuRow(iconDownload, 'Cópia de segurança', { action: 'export-data' }, backupMeta, 'backup')}
          ${menuRow(iconUpload, 'Restaurar cópia', { action: 'trigger-import' }, '', 'restore')}
          <button type="button" class="menu-row hidden" id="installBtn" data-action="install-app">
            <span class="menu-row__icon">${iconDownload}</span>
            <span class="menu-row__label">Instalar a app</span>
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
  openSheet('Perfil e definições', body);
  if (window.deferredInstallPrompt) qs('#installBtn', body).classList.remove('hidden');
}
