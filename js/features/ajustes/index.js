/* =========================================================
   features/ajustes/index.js — Os Ajustes (avatar do Início): contas, categorias, perfil, aparência e os teus dados.
   ========================================================= */

import { UI } from '../../core/state.js';
import { SET_PAGES } from '../../shared/screens.js';
import { actions } from './actions.js';
import { renderSettings } from './settings.js';

export { openAccountsSheet, openAdjustInfoSheet } from './accounts.js';

export const ajustes = {
  screens: {
    ajustes: {
      title: 'Ajustes',
      render: renderSettings,
      detail: () => UI.setPage,
      // #/ajustes/aparencia, /inicio ou /dados.
      route: (sub) => { if (SET_PAGES[sub]) UI.setPage = sub; },
      top: () => (UI.setPage
        ? { title: SET_PAGES[UI.setPage], back: { attrs: 'data-action="nav" data-tab="ajustes"', label: 'Voltar aos Ajustes' } }
        : { title: 'Ajustes', back: { attrs: 'data-action="nav" data-tab="dashboard"', label: 'Voltar ao Início' } })
    }
  },
  actions
};
