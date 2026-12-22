/* =========================================================
   features/futuro/actions.js — O que os botões do Futuro fazem: metas (o destino) e aplicações (o veículo).
   ========================================================= */

import { UI } from '../../core/state.js';
import { render } from '../../shared/navigate.js';
import { openGoalSheet } from './goal-form.js';
import { openLinkPotSheet, openPotGoalSheet, setPotGoal } from './links.js';
import { openGoalSaveSheet, openPotMoveEditSheet, openPotMoveSheet } from './moves.js';
import { openFutureMenu, openGoal, openPot } from './open.js';
import { openPotSheet } from './pot-form.js';
import { deleteGoal, deletePot } from './remove.js';

export const actions = {
  'new-goal': () => openGoalSheet(),
  'new-emergency': (t) => openGoalSheet(null, { name: 'Reserva', target: Number(t.dataset.amount) || 0, emergency: true }),
  'goal-moves-all': () => { UI.goalMovesAll = true; render(); },
  'open-goal': (t) => openGoal(t.dataset.id),
  'edit-goal': (t) => openGoalSheet(t.dataset.id),
  'delete-goal': (t) => deleteGoal(t.dataset.id),
  'goal-save': (t) => openGoalSaveSheet(t.dataset.id),
  'goal-link-pot': (t) => openLinkPotSheet(t.dataset.id),
  'pot-goal': (t) => openPotGoalSheet(t.dataset.id),
  'pot-set-goal': (t) => setPotGoal(t.dataset.id, t.dataset.goal),
  'new-pot': (t) => openPotSheet(null, t.dataset.goalId || null),
  'open-pot': (t) => openPot(t.dataset.id),
  'edit-pot': (t) => openPotSheet(t.dataset.id),
  'pot-move': (t) => openPotMoveSheet(t.dataset.id, t.dataset.kind),
  'edit-pot-move': (t) => openPotMoveEditSheet(t.dataset.id),
  'delete-pot': (t) => deletePot(t.dataset.id),
  'sv-menu': (t) => openFutureMenu(t.dataset.kind, t.dataset.id)
};
