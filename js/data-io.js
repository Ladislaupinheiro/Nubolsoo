/* =========================================================
   data-io.js — Cópia de segurança (partilha/Ficheiros), restauro validado e limpeza total dos dados.
   Os dados vivem só no aparelho; a cópia é a única proteção contra perda (Safari pode limpar o armazenamento).
   ========================================================= */

import { todayISO } from './core/format.js';
import { STATE, loadState, resetView } from './core/state.js';
import { migrate } from './core/migrate.js';
import { render } from './router.js';
import { saving } from './ui/form.js';
import { askConfirm, askTypedConfirm, closeSheet } from './ui/sheet.js';
import { startOnboarding } from './views/onboarding.js';
import { showToast } from './ui/toast.js';

const DAY = 864e5;
const BACKUP_STORES = ['transactions', 'budgetPlans', 'goals', 'savings', 'savingMoves', 'categories', 'people', 'kilapes', 'accounts', 'transfers', 'recurring'];
/* O que é deste telemóvel e não viaja na cópia: o PIN (um PIN antigo restaurado podia fechar-te cá fora) e a data da cópia. */
const DEVICE_KEYS = ['security', 'lockout', 'backup'];
/** De quantos em quantos dias o app lembra de fazer uma cópia. */
export const BACKUP_EVERY = 7;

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
  const d = backupAgeDays();
  return d === null || d >= BACKUP_EVERY;
}

/** Pede ao navegador que não apague os dados da app quando o armazenamento aperta. */
export async function requestPersistentStorage() {
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* sem suporte */ }
}

/* ----------------------- Exportar ----------------------- */
/** Tudo o que vai na cópia. */
export async function backupData() {
  const data = await DB.exportAll();
  data.settings = data.settings.filter((s) => !DEVICE_KEYS.includes(s.key));
  data._meta = { app: 'nubolso', version: 4, exportedAt: new Date().toISOString() };
  return data;
}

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
  await DB.put('settings', { key: 'backup', lastAt: Date.now() });
  await loadState();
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

/* ----------------------- Importar ----------------------- */
const isText = (v) => typeof v === 'string' && v !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const oneOf = (...list) => (v) => list.includes(v);
const optional = (ok) => (v) => v === undefined || v === null || ok(v);
/* O mínimo que cada registo tem de ter para o app não falhar nem fazer contas erradas. */
const SHAPE = {
  transactions: { id: isText, type: oneOf('income', 'expense'), amount: isNum, date: isDay, category: isText, items: optional((v) => Array.isArray(v) && v.every((x) => !!x && isText(x.name) && isNum(x.amount))) },
  transfers: { id: isText, fromId: isText, toId: isText, amount: isNum, date: isDay },
  accounts: { id: isText, name: isText, openingBalance: optional(isNum) },
  categories: { id: isText, name: isText, type: oneOf('income', 'expense') },
  people: { id: isText, name: isText },
  kilapes: { id: isText, personId: isText, kind: oneOf('lend', 'borrow', 'receive', 'pay', 'forgive'), amount: isNum, date: isDay },
  goals: { id: isText, name: isText, target: optional(isNum), deadline: optional(isDay) },
  savings: { id: isText, name: isText, holdIn: optional(isText) },
  savingMoves: { id: isText, potId: isText, kind: oneOf('in', 'out', 'value'), amount: isNum, date: isDay },
  recurring: { id: isText, type: oneOf('income', 'expense'), amount: isNum, startDate: isDay, frequency: oneOf('monthly', 'weekly', 'yearly'), category: isText },
  budgetPlans: { month: (v) => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v), limits: (v) => !!v && typeof v === 'object' && Object.values(v).every(isNum) },
  settings: { key: isText }
};
/** Todos os registos da cópia estão inteiros? */
const isSound = (data) => Object.entries(SHAPE).every(([store, shape]) => (data[store] || []).every((r) =>
  !!r && typeof r === 'object' && Object.entries(shape).every(([field, ok]) => ok(r[field]))));

/** Se faltar na cópia a conta, a pessoa ou a aplicação de um movimento, volta a criar-se: o movimento nunca se perde. */
function mendLinks(data) {
  const fill = (store, ids, make) => {
    const known = new Set(data[store].map((x) => x.id));
    new Set(ids.filter((id) => id && !known.has(id))).forEach((id) => data[store].push({ id, ...make }));
  };
  const of = (store, ...fields) => data[store].flatMap((x) => fields.map((f) => x[f]));
  fill('accounts', [...['transactions', 'recurring', 'kilapes', 'savingMoves'].flatMap((s) => of(s, 'accountId')), ...of('transfers', 'fromId', 'toId'), ...of('savings', 'holdIn')], { name: 'Conta recuperada', type: 'bank', openingBalance: 0, color: 'c0' });
  fill('people', of('kilapes', 'personId'), { name: 'Pessoa recuperada', phone: '', note: '', photo: null, relation: '', reminders: [], createdAt: todayISO() });
  fill('savings', of('savingMoves', 'potId'), { name: 'Aplicação recuperada', color: 'c0', icon: null, invest: 'cash', rate: null, maturity: null, goalId: null, createdAt: todayISO() });
}

/** Redesenha tudo depois de os dados mudarem por inteiro. */
async function reloadAll() {
  await loadState();
  resetView();
  closeSheet();
  render();
}

export async function importDataFromFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (e) {
    showToast('Este ficheiro não abre. Escolhe outra cópia.', 'warn'); return;
  }
  const present = BACKUP_STORES.filter((s) => Array.isArray(data && data[s]));
  if (!data || typeof data !== 'object' || !present.length) { showToast('Este ficheiro não é uma cópia do Nubolso', 'warn'); return; }
  const when = data._meta && data._meta.exportedAt ? ` de ${data._meta.exportedAt.slice(0, 10).split('-').reverse().join('/')}` : '';
  const ok = await askConfirm(`Restaurar a cópia${when}?`, 'Restaurar', true, `<b>Substitui</b> tudo o que tens agora pelo que está na cópia (${data.transactions ? data.transactions.length : 0} movimentos).`);
  if (!ok) return;
  const copy = Object.fromEntries([...BACKUP_STORES, 'settings'].map((s) => [s, Array.isArray(data[s]) ? data[s] : []]));
  if (!isSound(copy)) { showToast('Esta cópia está estragada. Nada mudou: escolhe outra.', 'warn'); return; }
  mendLinks(copy);
  // Uma cópia de uma versão anterior do app passa logo à forma de agora (as mesmas regras de quando o app abre).
  Object.assign(copy, migrate(copy).data);
  const before = await DB.exportAll(); // para poder voltar atrás
  const made = Date.parse(data._meta && data._meta.exportedAt);
  copy.settings = [
    ...copy.settings.filter((s) => !DEVICE_KEYS.includes(s.key)),
    ...before.settings.filter((s) => DEVICE_KEYS.includes(s.key) && s.key !== 'backup'),
    ...(Number.isNaN(made) ? [] : [{ key: 'backup', lastAt: made }])
  ];
  await DB.importAll(copy);
  await reloadAll();
  showToast('Cópia restaurada', 'ok', () => saving(async () => {
    await DB.importAll(before);
    await reloadAll();
    showToast('Voltou tudo ao que era');
  }), 15000);
}

/* ----------------------- Apagar tudo ----------------------- */
export async function wipeAllData() {
  const copy = backupLabel();
  const detail = `Movimentos, contas, metas, pessoas… <b>tudo sai deste telemóvel, para sempre</b>. Não há como voltar atrás. ${copy === 'nunca' ? 'Ainda <b>não fizeste nenhuma cópia de segurança</b>.' : `A tua última cópia foi ${copy}.`}`;
  const sure = await askTypedConfirm('Apagar todos os dados?', 'APAGAR', 'Apagar tudo', detail, { label: 'Fazer uma cópia de segurança primeiro', run: exportData });
  if (!sure) return;
  await DB.clearAll();
  await reloadAll();
  startOnboarding();
}
