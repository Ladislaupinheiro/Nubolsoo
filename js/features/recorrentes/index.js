/* =========================================================
   features/recorrentes/index.js — O que entra e sai todos os meses: marcar, prever e gerir as regras.
   ========================================================= */

import { ruleName } from '../../core/recurring.js';
import { STATE, UI } from '../../core/state.js';
import { actions } from './actions.js';
import { renderBills } from './list.js';

const openRule = () => (UI.recRule ? STATE.recurring.find((r) => r.id === UI.recRule) : null);

export const recorrentes = {
  screens: {
    recorrentes: {
      title: 'Movimentos',
      render: renderBills,
      detail: () => UI.recRule,
      top: () => {
        const rule = openRule();
        return rule ? { title: ruleName(rule), back: { attrs: 'data-action="rec-close"', label: 'Voltar às Recorrentes' } } : { title: 'Movimentos' };
      },
      // Na página de uma recorrente, as ações são dela: o + fica na lista.
      fab: () => (UI.recRule ? null : { action: 'open-recurring-form', label: 'Nova recorrente' })
    }
  },
  actions
};
