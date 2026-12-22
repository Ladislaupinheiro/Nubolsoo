/* =========================================================
   data/people.js — Gravar as pessoas, os kilapes (emprestar, receber, perdoar) e os apoios.
   ========================================================= */

import { supportCatOps } from '../core/categories.js';
import { SUPPORT_CAT } from '../core/constants.js';
import { todayISO } from '../core/dates.js';
import { uid } from '../core/ids.js';
import { shortName } from '../core/people.js';
import { uncheckOps } from '../core/reconciled.js';
import { STATE } from '../core/state.js';
import { save } from './save.js';

const now = () => new Date().toISOString();
const isLinked = (k) => (k.txId ? STATE.transactions.find((t) => t.id === k.txId) || null : null);

/** Um lançamento novo: { personId, kind, amount, date, accountId, note, due, plan }. `ops`: o que se grava junto (contas conferidas). */
export const addEntry = (entry, ops = []) => save([...ops, ['put', 'kilapes', { note: '', ...entry, id: uid(), createdAt: now() }]]);

/**
 * Um apoio: despesa em Apoio com o nome da pessoa. `monthly`: cria também a recorrente, e este apoio já é a primeira vez dela.
 * Sem conta (`offBook`), o dinheiro não saiu de nenhuma das tuas.
 */
export async function addSupport({ person, amount, date, accountId, note = '', offBook = false, monthly = false }, ops = []) {
  const tx = { id: uid(), type: 'expense', category: SUPPORT_CAT, amount, description: '', date, accountId, personId: person.id, ...(note ? { note } : {}) };
  const all = [...ops, ...supportCatOps()];
  if (monthly && !offBook) {
    const rule = {
      id: uid(), type: 'expense', category: SUPPORT_CAT, amount, description: `Apoio a ${shortName(person.name)}`,
      frequency: 'monthly', accountId, startDate: date, endDate: null, active: true, autoPost: false, variable: false, nextIndex: 0,
      personId: person.id, createdAt: todayISO()
    };
    all.push(['put', 'recurring', rule], ['put', 'transactions', { ...tx, description: rule.description, recurringId: rule.id, recurringDate: date }]);
  } else all.push(['put', 'transactions', offBook ? { ...tx, offBook: true } : tx]);
  await save(all);
}

/** Perdoar: o perdão e a despesa de apoio passam pela mesma conta (o saldo fica igual) e gravam-se juntos: um nunca existe sem o outro. */
export async function forgive(personId, amount, accountId) {
  const entryId = uid(), txId = uid(), date = todayISO();
  await save([
    ...supportCatOps(),
    ['put', 'kilapes', { id: entryId, personId, kind: 'forgive', amount, date, accountId, note: '', txId, createdAt: now() }],
    ['put', 'transactions', { id: txId, type: 'expense', category: SUPPORT_CAT, amount, description: 'Kilape perdoado', date, accountId, personId, forgiveId: entryId }]
  ]);
}

/** Muda um lançamento; num perdão, a despesa de apoio acompanha. */
export async function updateEntry(k, change, ops = []) {
  const tx = isLinked(k);
  await save([...ops, ['put', 'kilapes', { ...k, ...change }], ...(tx ? [['put', 'transactions', { ...tx, amount: change.amount, date: change.date }]] : [])]);
}

/** Apaga um lançamento (e a despesa de apoio, num perdão); as contas conferidas em `hit` deixam de o estar. */
export async function deleteEntry(k, hit = []) {
  const tx = isLinked(k);
  await save([...uncheckOps(hit), ['delete', 'kilapes', k.id], ...(tx ? [['delete', 'transactions', tx.id]] : [])]);
}

/** O prazo combinado: numa data (`due`), em prestações (`plan`) ou nenhum. */
export async function setTerms(k, { due, plan }) {
  const rec = { ...k };
  delete rec.due; delete rec.plan;
  if (due) rec.due = due;
  if (plan) rec.plan = plan;
  await save([['put', 'kilapes', rec]]);
}

export const savePerson = (person) => save([['put', 'people', person]]);

/** Fica escrito que hoje lembraste esta pessoa (uma vez por dia). */
export function markReminded(person) {
  const today = todayISO();
  return savePerson({ ...person, reminders: [...(person.reminders || []).filter((d) => d !== today), today] });
}

/** Apaga a pessoa e os kilapes dela. Os apoios e as recorrentes ficam, sem o nome. */
export async function deletePersonRecord(p, hit = []) {
  const entries = STATE.kilapes.filter((k) => k.personId === p.id);
  const linked = new Set(entries.filter((k) => k.txId).map((k) => k.txId));
  const nameless = (store, list) => list.map((x) => { const rest = { ...x }; delete rest.personId; return ['put', store, rest]; });
  await save([
    ...uncheckOps(hit),
    ...entries.map((k) => ['delete', 'kilapes', k.id]),
    ...[...linked].map((id) => ['delete', 'transactions', id]),
    ...nameless('transactions', STATE.transactions.filter((t) => t.personId === p.id && !linked.has(t.id))),
    ...nameless('recurring', STATE.recurring.filter((r) => r.personId === p.id)),
    ['delete', 'people', p.id]
  ]);
}
