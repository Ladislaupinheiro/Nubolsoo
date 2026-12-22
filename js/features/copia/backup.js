/* =========================================================
   features/copia/backup.js — Fazer e restaurar a cópia de segurança (partilha/Ficheiros). O conteúdo da cópia e as suas
   regras estão em data/backup.js. Os dados vivem só no aparelho: a cópia é a única proteção contra perda.
   ========================================================= */

import { todayISO } from '../../core/dates.js';
import { resetView } from '../../core/state.js';
import { BACKUP_EVERY, backupAgeDays, backupData, backupLabel, markBackupDone, readBackup, restoreBackup } from '../../data/backup.js';
import { loadState } from '../../data/load.js';
import { saving } from '../../shared/form.js';
import { iconAlert, iconCheck } from '../../shared/icons.js';
import { render } from '../../shared/navigate.js';
import { askConfirm, closeSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';

/** Entrega a cópia. Só devolve true quando há a certeza de que o ficheiro ficou guardado nalgum sítio. */
async function deliver(file) {
  // Folha de partilha do iOS: permite "Guardar em Ficheiros" (iCloud Drive), AirDrop, e-mail…
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  for (let again = false; canShare; again = true) {
    try {
      await navigator.share({ files: [file], title: 'Cópia de segurança Nubolso' });
      return true;
    } catch (e) {
      if (e && e.name === 'AbortError') return false; // fechaste a folha de partilha: não conta como cópia
      if (again) break;
      // O iOS só abre a partilha logo a seguir a um toque: se demorou a juntar os dados, pede-se outro.
      if (!(await askConfirm('A cópia está pronta', 'Guardar a cópia', false, 'Escolhe <b>Guardar em Ficheiros</b> para a teres sempre à mão.'))) return false;
    }
  }
  downloadFile(file);
  return askConfirm('A cópia ficou guardada?', 'Sim, ficou', false, `Procura <b>${file.name}</b> nas transferências.`);
}

/** Faz uma cópia de segurança. Devolve true se ficou mesmo guardada (só então conta como feita). */
export async function exportData() {
  const file = new File([JSON.stringify(await backupData())], `nubolso-copia-${todayISO()}.json`, { type: 'application/json' });
  if (!(await deliver(file))) return false;
  await markBackupDone();
  render();
  showToast('Cópia de segurança guardada');
  return true;
}

/** Guardar a cópia quando o app não arranca: só lê e entrega, sem mexer em nada. */
export async function rescueCopy() {
  if (await deliver(new File([JSON.stringify(await backupData())], `nubolso-copia-${todayISO()}.json`, { type: 'application/json' }))) showToast('Cópia de segurança guardada');
}

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // o ficheiro ainda está a ser escrito
}

/** Redesenha tudo depois de os dados mudarem por inteiro. */
export async function reloadAll() {
  await loadState();
  resetView();
  closeSheet();
  render();
}

export async function importDataFromFile(file) {
  const data = readBackup(await file.text().catch(() => ''));
  if (data === undefined) { showToast('Este ficheiro não abre. Escolhe outra cópia.', 'warn'); return; }
  if (data === null) { showToast('Este ficheiro não é uma cópia do Nubolso', 'warn'); return; }
  const when = data._meta && data._meta.exportedAt ? ` de ${data._meta.exportedAt.slice(0, 10).split('-').reverse().join('/')}` : '';
  const ok = await askConfirm(`Restaurar a cópia${when}?`, 'Restaurar', true, `<b>Substitui</b> tudo o que tens agora pelo que está na cópia (${data.transactions ? data.transactions.length : 0} movimentos).`);
  if (!ok) return;
  const undo = await restoreBackup(data);
  if (!undo) { showToast('Esta cópia está estragada. Nada mudou: escolhe outra.', 'warn'); return; }
  await reloadAll();
  showToast('Cópia restaurada', 'ok', () => saving(async () => {
    await undo();
    await reloadAll();
    showToast('Voltou tudo ao que era');
  }), 15000);
  return true;
}

/** A pílula do estado da cópia: âmbar quando falta ou é antiga (ícone e palavra), neutra-verde quando está em dia. */
export function backupBadge() {
  const age = backupAgeDays();
  if (age === null) return `<span class="badge badge--warn">${iconAlert}nunca feita</span>`;
  if (age >= BACKUP_EVERY) return `<span class="badge badge--warn">${iconAlert}${backupLabel()}</span>`;
  return `<span class="badge badge--good">${iconCheck}${backupLabel()}</span>`;
}
