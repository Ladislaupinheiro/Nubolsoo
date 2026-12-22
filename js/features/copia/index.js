/* =========================================================
   features/copia/index.js — A cópia de segurança: guardar e restaurar.
   ========================================================= */

import { qs } from '../../shared/dom.js';
import { saving } from '../../shared/form.js';
import { exportData, importDataFromFile } from './backup.js';

export { backupBadge, exportData, importDataFromFile, reloadAll, rescueCopy } from './backup.js';

export const copia = {
  actions: {
    'export-data': () => exportData(),
    'trigger-import': () => qs('#importInput').click()
  }
};

// O ficheiro escolhido em Os teus dados › Restaurar uma cópia.
document.addEventListener('change', (e) => {
  if (e.target.id !== 'importInput' || !e.target.files[0]) return;
  const file = e.target.files[0];
  saving(() => importDataFromFile(file));
  e.target.value = ''; // para o mesmo ficheiro poder ser escolhido outra vez
});
