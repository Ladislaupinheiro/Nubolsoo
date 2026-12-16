/* =========================================================
   views/nav.js — Navegação: a barra inferior pelos pilares (Início, Movimentos, Plano, Futuro, Pessoas)
   e o ecrã Ajustes (pelo avatar do Início): o teu dinheiro, o app e os teus dados, num só sítio.
   ========================================================= */

import { NAV_ITEMS, THEME_LABELS } from '../core/constants.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { iconAlert, iconWallet, iconChevronRight, iconDownload, iconLock, iconMoon, iconSun, iconTag, iconHash, iconTrash, iconUpload } from '../core/icons.js';
import { STATE, UI, closeDetails } from '../core/state.js';
import { render } from '../router.js';
import { avatarHtml } from '../ui/widgets.js';
import { BACKUP_EVERY, backupAgeDays, backupLabel } from '../data-io.js';

/* O último nível visto em cada separador (ex.: Plano → Recorrentes): voltar lá é voltar onde estavas. */
const lastSub = {};

export function renderBottomNav() {
  const nav = qs('#bottomnav');
  nav.innerHTML = NAV_ITEMS.map((item) => {
    const active = item.tabs.includes(UI.tab);
    if (active) lastSub[item.id] = UI.tab;
    // Tocar no separador onde já estás leva ao primeiro nível; noutro, volta ao último que viste.
    const tab = active ? item.tabs[0] : lastSub[item.id] || item.tabs[0];
    return `
    <button class="bottomnav__item ${active ? 'active' : ''}" data-action="nav" data-tab="${tab}" ${active ? 'aria-current="page"' : ''}>
      ${item.icon}
      <span>${item.label}</span>
    </button>`;
  }).join('');
}

/** Muda de ecrã, no primeiro nível. `view`: o que já deve vir aberto lá (ex.: { budgetCat: 'Saúde' }). */
export function setTab(tab, view = {}) {
  closeDetails();
  Object.assign(UI, view, { tab });
  location.hash = '#/' + tab;
  render();
  window.scrollTo(0, 0);
}

/** Cor de cada azulejo (como nas Definições do iOS): ajuda a reconhecer a opção sem ler. */
const TILE = {
  wallet: '#3fae7a', theme: '#6f7785', tag: '#c9832f', hash: '#8a6fd1', lock: '#5d6470', backup: '#3b82c4', restore: '#3b82c4'
};

function menuRow(iconSvg, label, dataAttrs, meta, tone) {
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

const group = (title, rows) => `
  <section class="menu-group">
    ${title ? `<h2 class="menu-group__title">${title}</h2>` : ''}
    <div class="menu-list">${rows}</div>
  </section>`;

/* ======================= Ajustes (avatar do Início) ======================= */

export function renderSettings(main) {
  const profile = STATE.profile || {};
  // Cópia em falta ou antiga: aviso com ícone e palavra (os dados só existem neste aparelho).
  const age = backupAgeDays();
  const backupMeta = age === null || age >= BACKUP_EVERY ? `<b class="menu-row__warn">${iconAlert}${backupLabel()}</b>` : backupLabel();
  const wrap = el(`
    <div class="stack settings">
      <button type="button" class="profile-card" data-action="open-profile-sheet">
        ${avatarHtml(profile.photo, profile.name, 'avatar--md')}
        <div class="profile-card__body">
          <strong>${profile.name ? escapeHtml(profile.name) : 'Como te chamas?'}</strong>
          <span>O teu nome e a foto</span>
        </div>
        ${iconChevronRight}
      </button>

      ${group('O teu dinheiro', `
        ${menuRow(iconWallet, 'Contas e carteiras', { action: 'open-accounts-sheet' }, String(STATE.accounts.length), 'wallet')}
        ${menuRow(iconTag, 'Categorias', { action: 'open-categories-sheet' }, String(STATE.categories.length), 'tag')}
        ${menuRow(iconHash, 'Etiquetas', { action: 'open-tags-sheet' }, '', 'hash')}`)}

      ${group('O app', `
        ${menuRow(UI.themeResolved === 'light' ? iconSun : iconMoon, 'Aparência', { action: 'open-theme-sheet' }, THEME_LABELS[UI.themePref] || '', 'theme')}
        ${menuRow(iconLock, 'Segurança', { action: 'open-security-sheet' }, STATE.security ? 'Código ligado' : '', 'lock')}`)}

      ${group('Os teus dados', `
        ${menuRow(iconDownload, 'Cópia de segurança', { action: 'export-data' }, backupMeta, 'backup')}
        ${menuRow(iconUpload, 'Restaurar cópia', { action: 'trigger-import' }, '', 'restore')}
        <button type="button" class="menu-row hidden" id="installBtn" data-action="install-app">
          <span class="menu-row__icon">${iconDownload}</span>
          <span class="menu-row__label">Instalar o app</span>
          ${iconChevronRight}
        </button>`)}
      <input type="file" id="importInput" accept="application/json" class="hidden">

      ${group('', `
        <button type="button" class="menu-row danger" data-action="wipe-data">
          <span class="menu-row__icon">${iconTrash}</span>
          <span class="menu-row__label">Apagar todos os dados</span>
        </button>`)}

      <p class="settings__note">Os teus dados ficam só neste aparelho. Uma cópia de segurança guarda-os num ficheiro.</p>
    </div>
  `);
  if (window.deferredInstallPrompt) qs('#installBtn', wrap).classList.remove('hidden');
  main.appendChild(wrap);
}
