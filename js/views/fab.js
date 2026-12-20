/* =========================================================
   views/fab.js — O "+" (novo movimento): o mesmo botão em todos os ecrãs, no canto inferior direito,
   ao alcance do polegar. Uma só ação principal no app inteiro; as ações de cada ecrã ficam dentro dele.
   No primeiro uso de um ecrã ([data-first-use]), a ação dele é a única: o + só aparece quando já há dados.
   ========================================================= */

import { iconPlus } from '../core/icons.js';
import { UI } from '../core/state.js';
import { qs } from '../core/dom.js';

/** Corre depois do ecrã, para saber se ele está no primeiro uso. */
export function renderFab() {
  const host = qs('#fab');
  const show = UI.tab !== 'ajustes' && UI.tab !== 'pessoas' && !qs('#main [data-first-use]');
  document.body.classList.toggle('has-fab', show);
  if (!show) { host.innerHTML = ''; return; }
  // O botão fica o mesmo de ecrã para ecrã (só entra com movimento quando aparece).
  if (!host.firstChild) host.innerHTML = `<button type="button" class="fab" data-action="open-tx-sheet" aria-label="Novo movimento">${iconPlus}</button>`;
  // Numa conta (Movimentos), o movimento novo já vem com ela escolhida.
  const btn = host.firstChild;
  if (UI.tab === 'transacoes' && UI.txAccount) btn.dataset.account = UI.txAccount; else delete btn.dataset.account;
}
