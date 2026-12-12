/* =========================================================
   data-io.js — Cópia de segurança (partilha/Ficheiros), restauro validado e limpeza total dos dados.
   Os dados vivem só no aparelho; a cópia é a única proteção contra perda (Safari pode limpar o armazenamento).
   ========================================================= */

import { todayISO } from './core/format.js';
import { STATE, loadState } from './core/state.js';
import { render } from './router.js';
import { askConfirm, closeSheet } from './ui/sheet.js';
import { startOnboarding } from './views/onboarding.js';
import { showToast } from './ui/toast.js';

const DAY = 864e5;
const BACKUP_STORES = ['transactions', 'budgetPlans', 'goals', 'savings', 'savingMoves', 'categories', 'people', 'kilapes', 'accounts', 'transfers', 'recurring'];

/* ----------------------- Estado da cópia ----------------------- */
export function backupAgeDays() {
  const last = STATE.backup && STATE.backup.lastAt;
  return last ? Math.floor((Date.now() - last) / DAY) : null;
}

export function backupLabel() {
  const d = backupAgeDays();
  if (d === null) return 'nunca';
  if (d === 0) return 'hoje';
  return d === 1 ? 'ontem' : `há ${d} dias`;
}

/** Deve o Início lembrar de fazer cópia? Só depois de haver dados que valham a pena (≥ 5 movimentos). */
export function backupReminderDue() {
  if (STATE.transactions.length < 5) return false;
  const snooze = STATE.backup && STATE.backup.snoozeUntil;
  if (snooze && Date.now() < snooze) return false;
  const d = backupAgeDays();
  return d === null || d >= 30;
}

export async function snoozeBackupReminder() {
  await DB.put('settings', { ...(STATE.backup || {}), key: 'backup', snoozeUntil: Date.now() + 7 * DAY });
  await loadState();
}

/** Pede ao navegador que não apague os dados da app quando o armazenamento aperta. */
export async function requestPersistentStorage() {
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* sem suporte */ }
}

/* ----------------------- Exportar ----------------------- */
export async function exportData() {
  const data = await DB.exportAll();
  data._meta = { app: 'nubolso', version: 2, exportedAt: new Date().toISOString() };
  const json = JSON.stringify(data);
  const name = `nubolso-copia-${todayISO()}.json`;
  const file = new File([json], name, { type: 'application/json' });

  // Folha de partilha do iOS: permite "Guardar em Ficheiros" (iCloud Drive), AirDrop, e-mail…
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Cópia de segurança Nubolso' });
    } catch (e) {
      if (e && e.name === 'AbortError') return false; // o utilizador fechou a folha: não conta como cópia
      downloadFile(file, name);
    }
  } else {
    downloadFile(file, name);
  }
  await DB.put('settings', { key: 'backup', lastAt: Date.now(), snoozeUntil: 0 });
  await loadState();
  render();
  showToast('Cópia de segurança guardada');
  return true;
}

function downloadFile(file, name) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ----------------------- Importar ----------------------- */
export async function importDataFromFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (e) {
    showToast('Ficheiro inválido', 'warn'); return;
  }
  const present = BACKUP_STORES.filter((s) => Array.isArray(data && data[s]));
  if (!data || typeof data !== 'object' || !present.length) { showToast('Este ficheiro não é uma cópia do Nubolso', 'warn'); return; }
  const when = data._meta && data._meta.exportedAt ? ` de ${data._meta.exportedAt.slice(0, 10).split('-').reverse().join('/')}` : '';
  const ok = await askConfirm(`Restaurar a cópia${when}?`, 'Restaurar', true, `<b>Substitui</b> tudo o que tens agora pelo que está na cópia (${data.transactions ? data.transactions.length : 0} movimentos).`);
  if (!ok) return;
  try {
    await DB.importAll(data);
    await loadState();
    closeSheet();
    render();
    showToast('Cópia restaurada');
  } catch (err) {
    showToast('Não foi possível restaurar', 'warn');
  }
}

/* ----------------------- Apagar tudo ----------------------- */
export async function wipeAllData() {
  if (!(await askConfirm('Apagar todos os dados?', 'Apagar tudo', true, 'Movimentos, contas, metas, kilapes… tudo sai desta app, para sempre. Se tiveres dúvidas, faz antes uma cópia de segurança.'))) return;
  await Promise.all(['transactions', 'budgetPlans', 'goals', 'savings', 'savingMoves', 'categories', 'people', 'kilapes', 'accounts', 'transfers', 'recurring', 'settings'].map((s) => DB.clear(s)));
  await loadState();
  closeSheet();
  render();
  startOnboarding();
}
