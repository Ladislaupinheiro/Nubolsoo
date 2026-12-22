/* =========================================================
   features/atualizar/index.js — O aviso de versão nova: instalar agora ou depois, sem sair do app.
   ========================================================= */

import { updateLater, updateNow } from './update.js';

export { setupUpdates, takeUpdateHandoff, updateReady } from './update.js';

export const atualizar = {
  screens: {},
  actions: {
    'update-now': () => updateNow(),
    'update-later': () => updateLater()
  }
};
