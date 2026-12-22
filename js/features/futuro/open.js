/* =========================================================
   features/futuro/open.js — Abrir a página de uma meta ou de uma aplicação, e o ⋮ delas.
   ========================================================= */

import { goalById, potById } from '../../core/savings.js';
import { UI } from '../../core/state.js';
import { catIconSvg } from '../../shared/cat-icons.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { iconTrash } from '../../shared/icons.js';
import { render } from '../../shared/navigate.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';

export function openGoal(id) {
  closeSheet();
  UI.tab = 'futuro';
  UI.goalId = id;
  UI.potId = null;
  UI.goalMovesAll = false;
  history.pushState(null, '', '#/futuro/meta/' + id);
  render();
  window.scrollTo(0, 0);
}

export function openPot(id) {
  closeSheet();
  UI.tab = 'futuro';
  UI.potId = id;
  UI.goalId = null;
  history.pushState(null, '', '#/futuro/' + id);
  render();
  window.scrollTo(0, 0);
}

/** O ⋮ do topo de uma meta ou aplicação: editar e apagar (o apagar pede para manter o dedo). */
export function openFutureMenu(kind, id) {
  const isGoal = kind === 'goal';
  const x = isGoal ? goalById(id) : potById(id);
  if (!x) return;
  const word = isGoal ? 'meta' : 'aplicação';
  openSheet(escapeHtml(x.name), el(`
    <div class="more-menu">
      <button type="button" class="more-menu__item" data-action="${isGoal ? 'edit-goal' : 'edit-pot'}" data-id="${x.id}" data-close-sheet>${catIconSvg('pencil')}Editar ${word}</button>
      <button type="button" class="more-menu__item" data-action="${isGoal ? 'delete-goal' : 'delete-pot'}" data-id="${x.id}" data-close-sheet>${iconTrash}Apagar ${word}</button>
    </div>`));
}
