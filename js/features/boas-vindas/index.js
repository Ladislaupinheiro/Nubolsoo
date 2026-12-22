/* =========================================================
   features/boas-vindas/index.js — A primeira utilização e pôr o app no ecrã principal.
   ========================================================= */

import { render } from '../../shared/navigate.js';
import { closeSheet } from '../../shared/sheet.js';
import { installLater, openInstall } from './install.js';

export { canInstall, installCardHtml, installLater, isIOS } from './install.js';
export { shouldOnboard, startOnboarding } from './onboarding.js';

export const boasVindas = {
  actions: {
    'install-app': () => { closeSheet(); openInstall(); },
    'install-later': () => { installLater(); render(); }
  }
};
