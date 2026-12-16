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
  const show = UI.tab !== 'ajustes' && !qs('#main [data-first-use]');
  document.body.classList.toggle('has-fab', show);
  if (!show) { host.innerHTML = ''; return; }
  // Numa conta (Movimentos), o movimento novo já vem com ela escolhida.
  const acc = UI.tab === 'transacoes' && UI.txAccount ? ` data-account="${UI.txAccount}"` : '';
  host.innerHTML = `<button type="button" class="fab" data-action="open-tx-sheet"${acc} aria-label="Novo movimento">${iconPlus}</button>`;
}
