/* =========================================================
   features/pessoas/open.js — Abrir a página de uma pessoa.
   ========================================================= */

import { UI } from '../../core/state.js';
import { render } from '../../shared/navigate.js';
import { closeSheet } from '../../shared/sheet.js';

export function openPerson(id) {
  closeSheet();
  UI.tab = 'pessoas';
  UI.personId = id;
  UI.personShowAll = false;
  history.pushState(null, '', '#/pessoas/' + id);
  render();
  window.scrollTo(0, 0);
}
