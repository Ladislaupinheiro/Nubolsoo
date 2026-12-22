/* =========================================================
   app/fab.js — O "+": no canto inferior direito, ao alcance do polegar. O que faz é de cada ecrã (o seu `fab`).
   No primeiro uso de um ecrã ([data-first-use]), a ação dele é a única: o + só aparece quando já há dados.
   ========================================================= */

import { qs } from '../shared/dom.js';
import { iconPlus } from '../shared/icons.js';

/** Corre depois do ecrã, para saber se ele está no primeiro uso. */
export function renderFab(fab) {
  const host = qs('#fab');
  const show = !!fab && !qs('#main [data-first-use]');
  document.body.classList.toggle('has-fab', show);
  if (!show) { host.innerHTML = ''; return; }
  // O botão fica o mesmo de ecrã para ecrã (só entra com movimento quando aparece).
  if (!host.firstChild) host.innerHTML = `<button type="button" class="fab">${iconPlus}</button>`;
  const btn = host.firstChild;
  btn.dataset.action = fab.action;
  btn.setAttribute('aria-label', fab.label);
  const { account } = fab.data || {};
  if (account) btn.dataset.account = account; else delete btn.dataset.account;
}
