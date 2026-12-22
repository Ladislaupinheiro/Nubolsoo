/* =========================================================
   data/transactions.js — Gravar um movimento, com tudo o que nasce com ele.
   ========================================================= */

import { supportCatOps } from '../core/categories.js';
import { SUPPORT_CAT } from '../core/constants.js';
import { todayISO } from '../core/dates.js';
import { uid } from '../core/ids.js';
import { save } from './save.js';

/**
 * Guarda o movimento e, na mesma gravação, a categoria do apoio (se for um), a pessoa nova, a recorrente que ele começa
 * (`repeats`: este movimento conta como a primeira vez dela) e as outras entradas escritas na mesma folha
 * (`extras` = [{ amount, date, m }], cada uma no seu dia e ligada à sua recorrente `m`).
 */
export async function saveTransaction(record, { extras = [], newPerson = null, repeats = false } = {}, ops = []) {
  const all = [...ops], support = record.type === 'expense' && record.category === SUPPORT_CAT;
  let tx = record;
  if (support) all.push(...supportCatOps());
  if (newPerson) all.push(['put', 'people', newPerson]);
  if (repeats) {
    const rule = {
      id: uid(), type: tx.type, category: tx.category, amount: tx.amount, description: tx.description,
      frequency: 'monthly', accountId: tx.accountId, startDate: tx.date, endDate: null,
      active: true, autoPost: false, variable: false, nextIndex: 0, createdAt: todayISO(),
      ...(support && tx.personId ? { personId: tx.personId } : {}), ...(tx.sub ? { sub: tx.sub } : {})
    };
    all.push(['put', 'recurring', rule]);
    tx = { ...tx, recurringId: rule.id, recurringDate: tx.date };
  }
  all.push(['put', 'transactions', tx]);
  extras.forEach((x) => {
    const t = { ...record, id: uid(), amount: x.amount, date: x.date };
    delete t.recurringId;
    delete t.recurringDate;
    if (x.m) { t.recurringId = x.m.rule.id; t.recurringDate = x.m.date; }
    all.push(['put', 'transactions', t]);
  });
  await save(all);
}
