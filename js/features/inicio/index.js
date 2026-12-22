/* =========================================================
   features/inicio/index.js — O Início: quanto tens, se chega, e o que tens de tratar.
   ========================================================= */

import { actions } from './actions.js';
import { renderDashboard } from './home.js';
import { homeTop } from './top.js';

export const inicio = {
  screens: { dashboard: { title: 'Início', render: renderDashboard, top: homeTop } },
  actions
};
