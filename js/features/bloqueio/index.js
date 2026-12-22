/* =========================================================
   features/bloqueio/index.js — O código: ligar, mudar e o ecrã de bloqueio.
   ========================================================= */

import { openPinFormSheet, openSecuritySheet, showLockScreen } from './lock.js';

export { isPinSet, resumeHidden, setupAutoLock, showLockScreen, whenUnlocked } from './lock.js';

export const bloqueio = {
  actions: {
    'open-security-sheet': () => openSecuritySheet(),
    'lock-now': () => showLockScreen(),
    'open-pin-form': (t) => openPinFormSheet(t.dataset.mode)
  }
};
