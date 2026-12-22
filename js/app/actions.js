/* =========================================================
   app/actions.js — Os toques: um elemento com [data-action] corre a ação com esse nome (cada funcionalidade tem as
   suas, em features/<área>/actions.js). Aqui fica só o que vale para todas: navegar, não repetir, segurar para apagar.
   ========================================================= */

import { thisMonthView } from '../core/state.js';
import { qs } from '../shared/dom.js';
import { saving } from '../shared/form.js';
import { holdOk } from '../shared/hold.js';
import { setTab } from '../shared/navigate.js';
import { closeSheet } from '../shared/sheet.js';
import { ACTIONS } from './features.js';

/* Mudar de ecrã e fechar a folha: são do app, não de uma área. */
const BASE = {
  // `data-now`: vem de um número deste mês (Início), e o ecrã abre nesse mês, sem filtros antigos.
  nav: (t) => setTab(t.dataset.tab, t.dataset.now ? thisMonthView() : {}),
  'nav-more': (t) => { closeSheet(); setTab(t.dataset.tab, t.dataset.now ? thisMonthView() : {}); },
  'close-sheet': () => closeSheet()
};

/* Tocar duas vezes nunca faz duas vezes: uma ação só volta a correr quando a anterior acabou (os formulários têm a
   mesma regra em shared/form.js). Se uma ação falhar a gravar, diz-se sempre. */
const running = new Set();

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  // Manter premido (shared/hold.js): um toque rápido não apaga; só o clique depois de segurar (ou do teclado).
  if (t.matches('[data-hold]') && !holdOk(t, e)) return;
  const key = JSON.stringify(t.dataset);
  if (running.has(key)) { e.preventDefault(); return; }
  running.add(key);
  try { await saving(() => runAction(t)); } finally { running.delete(key); }
});

async function runAction(t) {
  const { action } = t.dataset;
  if (BASE[action]) { BASE[action](t); return; }
  // Botões dentro de uma folha que levam a outro sítio (ex.: "O que tens de tratar"): fecham-na primeiro.
  if (t.hasAttribute('data-close-sheet') && qs('#sheetOverlay')) closeSheet();
  if (ACTIONS[action]) await ACTIONS[action](t);
}

// Linhas tocáveis que não são <button> (têm um botão lá dentro): Enter e Espaço abrem como um toque.
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-action]')) {
    e.preventDefault();
    e.target.click();
  }
});
