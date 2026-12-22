/* =========================================================
   app/bottomnav.js — A barra inferior, pelos pilares: Início, Movimentos, Futuro e Pessoas.
   ========================================================= */

import { UI } from '../core/state.js';
import { qs } from '../shared/dom.js';
import { NAV_ITEMS } from '../shared/screens.js';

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
