/* =========================================================
   app/topbar.js — Cabeçalho com título grande (estilo iOS). O que lá vai é de cada ecrã (o seu `top`, ver features.js):
     title, plain (o nome curto da barra compacta e do separador do navegador), kicker (a linha por cima),
     back ({ attrs, label }: o ‹ voltar), actions (os botões à direita), home e wire(topbar).
   A ação principal de cada ecrã fica no botão flutuante (fab.js).
   ========================================================= */

import { UI } from '../core/state.js';
import { escapeHtml } from '../shared/dom.js';
import { iconChevronLeft } from '../shared/icons.js';
import { SCREENS } from './features.js';

const backHtml = (b) => `<button type="button" class="topbar__back" ${b.attrs} aria-label="${escapeHtml(b.label)}">${iconChevronLeft}</button>`;

export function renderTopbar() {
  const topbar = document.getElementById('topbar');
  const screen = SCREENS[UI.tab] || SCREENS.dashboard;
  const { title, plain = title, kicker = '', back = null, actions = '', home = false, wire = null } = screen.top();
  // Título pequeno da barra compacta (aparece ao fazer scroll — ver main.js) e do separador do navegador.
  const compact = document.getElementById('navcompact');
  if (compact) compact.textContent = plain;
  document.title = `${plain} · Nubolso`;
  topbar.classList.toggle('topbar--home', home);
  topbar.innerHTML = `
    <div class="topbar__row">
      <div class="topbar__lead">
        ${back ? backHtml(back) : ''}
        <div class="topbar__heading">
          ${kicker ? `<div class="topbar__kicker">${escapeHtml(kicker)}</div>` : ''}
          <h1 class="topbar__title" tabindex="-1">${escapeHtml(title)}</h1>
        </div>
      </div>
      <div class="topbar__actions">
        ${actions}
      </div>
    </div>
  `;
  if (wire) wire(topbar);
}
