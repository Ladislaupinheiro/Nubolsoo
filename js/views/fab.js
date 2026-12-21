/* =========================================================
   views/fab.js — O "+": no canto inferior direito, ao alcance do polegar.
   Em Movimentos › Lista regista um movimento; em Movimentos › Recorrentes junta uma recorrente nova.
   No primeiro uso de um ecrã ([data-first-use]), a ação dele é a única: o + só aparece quando já há dados.
   ========================================================= */

import { iconPlus } from '../core/icons.js';
import { UI } from '../core/state.js';
import { qs } from '../core/dom.js';

const FABS = {
  transacoes: { action: 'open-tx-sheet', label: 'Novo movimento' },
  recorrentes: { action: 'open-recurring-form', label: 'Nova recorrente' }
};

/** Corre depois do ecrã, para saber se ele está no primeiro uso. */
export function renderFab() {
  const host = qs('#fab');
  const fab = FABS[UI.tab];
  // Na página de uma recorrente, as ações são dela: o + fica na lista.
  const show = !!fab && !(UI.tab === 'recorrentes' && UI.recRule) && !qs('#main [data-first-use]');
  document.body.classList.toggle('has-fab', show);
  if (!show) { host.innerHTML = ''; return; }
  // O botão fica o mesmo de ecrã para ecrã (só entra com movimento quando aparece).
  if (!host.firstChild) host.innerHTML = `<button type="button" class="fab">${iconPlus}</button>`;
  const btn = host.firstChild;
  btn.dataset.action = fab.action;
  btn.setAttribute('aria-label', fab.label);
  // Numa conta (Movimentos), o movimento novo já vem com ela escolhida.
  if (UI.tab === 'transacoes' && UI.txAccount) btn.dataset.account = UI.txAccount; else delete btn.dataset.account;
}
