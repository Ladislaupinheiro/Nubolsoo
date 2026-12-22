/* =========================================================
   features/futuro/index.js — Reserva, metas e investimento.
   ========================================================= */

import { goalById, potById } from '../../core/savings.js';
import { UI } from '../../core/state.js';
import { iconMoreDots } from '../../shared/icons.js';
import { topButton } from '../../shared/screens.js';
import { actions } from './actions.js';
import { renderFuture } from './future.js';

export { openGoalSheet } from './goal-form.js';

/** Numa meta ou aplicação, o nome dela; uma aplicação de uma meta volta à meta (de onde normalmente se chega). */
function top() {
  const x = UI.goalId ? goalById(UI.goalId) : UI.potId ? potById(UI.potId) : null;
  if (!x) return { title: 'Futuro' };
  const goal = UI.potId && x.goalId ? goalById(x.goalId) : null;
  return {
    title: x.name,
    back: goal ? { attrs: `data-action="open-goal" data-id="${goal.id}"`, label: 'Voltar à meta' }
      : { attrs: 'data-action="nav-more" data-tab="futuro"', label: 'Voltar a Futuro' },
    actions: topButton(`data-action="sv-menu" data-kind="${UI.goalId ? 'goal' : 'pot'}" data-id="${x.id}"`, `Mais opções de ${x.name}`, iconMoreDots)
  };
}

export const futuro = {
  screens: {
    futuro: {
      title: 'Futuro',
      render: renderFuture,
      detail: () => UI.goalId || UI.potId,
      // #/futuro/meta/<id> (meta) ou #/futuro/<id> (aplicação).
      route: (sub, sub2) => { if (sub === 'meta') UI.goalId = sub2 || null; else UI.potId = sub; },
      top
    }
  },
  actions
};
