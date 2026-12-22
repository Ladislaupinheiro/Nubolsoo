/* =========================================================
   data/accounts.js — Gravar as contas: criar e mudar, transferir, conferir e acertar o saldo.
   ========================================================= */

import { accountById } from '../core/balances.js';
import { catOps } from '../core/categories.js';
import { adjustTx, UNRECORDED } from '../core/constants.js';
import { uid } from '../core/ids.js';
import { frozen } from '../core/past.js';
import { save } from './save.js';

export const saveAccount = (account) => save([['put', 'accounts', account]]);

/** Transferência entre contas tuas (nova, ou a mudança de `old`). */
export const saveTransfer = ({ from, to, amount, date, note }, old = null, ops = []) => save([...ops, ['put', 'transfers', {
  ...(old || {}), id: old ? old.id : uid(), fromId: from, toId: to, amount, date, note,
  createdAt: old && old.createdAt ? old.createdAt : new Date().toISOString()
}]]);

/** O que se grava por uma diferença de saldo: com `category`, um gasto ou uma entrada a sério; sem ela, um acerto neutro. */
export function gapOps(id, accountId, diff, date, category = '') {
  if (!category) return [['put', 'transactions', adjustTx(id, accountId, diff, date)]];
  const type = diff > 0 ? 'income' : 'expense';
  return [...catOps(category, type), ['put', 'transactions', { id, type, amount: Math.abs(diff), category, description: UNRECORDED[type], date, accountId }]];
}

/** Conferir a conta `acc` no dia `date`: grava a diferença (se houver) e a conta fica conferida até esse dia. */
export async function checkAccount(acc, date, diff, category = '') {
  // Conferir um dia que já estava no saldo fixo (a registar o que já passou): a âncora passa a saldo inicial,
  // senão o acerto desse dia não mexia em nada.
  const cur = accountById(acc.id) || acc;
  const fresh = cur.anchor && date <= cur.anchor.date ? frozen(cur) : cur;
  const checkedAt = !diff && fresh.checkedAt && fresh.checkedAt > date ? fresh.checkedAt : date;
  await save([...(diff ? gapOps(uid(), acc.id, diff, date, category) : []), ['put', 'accounts', { ...fresh, checkedAt }]]);
}
