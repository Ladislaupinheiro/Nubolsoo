/* =========================================================
   data/backup.js — A cópia de segurança: o que leva, se está inteira, e como se restaura.
   Os dados vivem só no aparelho; a cópia é a única proteção contra perda (Safari pode limpar o armazenamento).
   Partilhar, escolher o ficheiro e perguntar é com features/copia/backup.js.
   ========================================================= */

import { todayISO } from '../core/dates.js';
import { migrate } from '../core/migrate.js';
import { STATE } from '../core/state.js';
import { DB } from './db.js';
import { loadState } from './load.js';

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

/** O texto de um ficheiro → a cópia. undefined: não abre; null: abre, mas não é uma cópia do Nubolso. */
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { return undefined; }
  return data && typeof data === 'object' && BACKUP_STORES.some((s) => Array.isArray(data[s])) ? data : null;
}

/**
 * Troca tudo o que está guardado pela cópia. Devolve a função que volta atrás, ou null se a cópia estiver estragada
 * (e aí nada muda). O que é deste telemóvel (o código) fica como estava.
 */
export async function restoreBackup(data) {
  const copy = Object.fromEntries([...BACKUP_STORES, 'settings'].map((s) => [s, Array.isArray(data[s]) ? data[s] : []]));
  if (!isSound(copy)) return null;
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
  return () => DB.importAll(before);
}

/** A cópia ficou mesmo guardada: conta como feita agora. */
export async function markBackupDone() {
  await DB.put('settings', { key: 'backup', lastAt: Date.now() });
  await loadState();
}
