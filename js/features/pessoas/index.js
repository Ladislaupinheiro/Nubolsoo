/* =========================================================
   features/pessoas/index.js — Quem te deve, a quem deves e quem apoias.
   ========================================================= */

import { personById } from '../../core/people.js';
import { STATE, UI } from '../../core/state.js';
import { iconMoreDots, iconUserPlus } from '../../shared/icons.js';
import { topButton } from '../../shared/screens.js';
import { actions } from './actions.js';
import { renderPeople } from './people.js';

export { openEntrySheet } from './entry.js';

function top() {
  const p = UI.personId ? personById(UI.personId) : null;
  if (!p) return { title: 'Pessoas', actions: STATE.people.length ? topButton('data-action="pp-new-person"', 'Adicionar pessoa', iconUserPlus) : '' };
  return {
    title: p.name,
    back: { attrs: 'data-action="nav-more" data-tab="pessoas"', label: 'Voltar a Pessoas' },
    actions: topButton(`data-action="pp-menu" data-id="${p.id}"`, `Mais opções de ${p.name}`, iconMoreDots)
  };
}

export const pessoas = {
  screens: {
    pessoas: { title: 'Pessoas', render: renderPeople, detail: () => UI.personId, route: (sub) => { UI.personId = sub; }, top }
  },
  actions
};
