/* =========================================================
   data/recurring.js — Gravar as recorrentes: marcar e desmarcar uma vez, saltar, ligar a um movimento e registar as automáticas.
   ========================================================= */

import { todayISO } from '../core/dates.js';
import { candidateTx } from '../core/rec-match.js';
import { isAuto, isPaid, isSkipped, occurrenceDate, paidTx, settlePlan, txOf, unlinked } from '../core/recurring.js';
import { STATE } from '../core/state.js';
import { DB } from './db.js';
import { save } from './save.js';

/* Criar movimentos de recorrentes é sempre um de cada vez: quem vem a seguir já vê o que o anterior criou e não repete. */
export let queue = Promise.resolve();

const inTurn = (fn) => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

/** Marca uma ocorrência como paga/recebida: cria o movimento ligado à regra, no dia `on` em que aconteceu (por omissão, o de settlePlan). */
export const settleOccurrence = (ruleId, date, amount, ops, on) => inTurn(() => settle(ruleId, date, amount, ops, on));

export async function settle(ruleId, date, amount, ops = [], on = '') {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  if (!rule || isPaid(rule, date)) return;
  const plan = settlePlan(rule, date);
  await save([...ops, ['put', 'transactions', txOf(rule, date, { ...plan, date: on || plan.date, amount: amount > 0 ? amount : rule.amount })]]);
}

/**
 * Desfaz o pagamento. Só apaga o movimento se foi a recorrente a criá-lo; um que escreveste tu fica, e só se desliga.
 * Devolve o movimento como estava (null se não havia), para dar para voltar atrás.
 */
export const unsettleOccurrence = (ruleId, date, ops = []) => inTurn(async () => {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  const tx = rule && paidTx(rule.id, date);
  if (!tx) return null;
  await save([...ops, tx.byRule ? ['delete', 'transactions', tx.id] : ['put', 'transactions', unlinked(tx)]]);
  return tx;
});

/**
 * Gera os movimentos das regras automáticas cujas datas já chegaram. Se já registaste esse movimento à mão
 * (candidateTx), liga-o em vez de criar outro. Devolve os movimentos criados.
 */
export const processRecurring = () => inTurn(postDue);

async function postDue() {
  const today = todayISO();
  const created = [], ops = [];
  const used = new Set();
  for (const rule of STATE.recurring) {
    if (rule.active === false || !isAuto(rule)) continue;
    let i = rule.nextIndex || 0;
    const start = i;
    while (i - start < 500) {
      const date = occurrenceDate(rule, i);
      if (date > today || (rule.endDate && date > rule.endDate)) break;
      i++;
      if (isPaid(rule, date) || isSkipped(rule, date)) continue;
      const mine = candidateTx(rule, date);
      if (mine && !used.has(mine.id)) {
        used.add(mine.id);
        ops.push(['put', 'transactions', { ...mine, recurringId: rule.id, recurringDate: date }]);
      } else {
        const tx = txOf(rule, date, { date, accountId: rule.accountId || STATE.accounts[0].id, amount: rule.amount });
        ops.push(['put', 'transactions', tx]);
        created.push(tx);
      }
    }
    if (i !== start) ops.push(['put', 'recurring', { ...rule, nextIndex: i }]);
  }
  // O movimento e o avanço da regra gravam-se juntos: nunca fica um sem o outro (e nada se repete).
  if (ops.length) await save(ops);
  return created;
}

/** Uma vez que não vai acontecer deixa de aparecer e de contar (`skip` = false volta a pô-la). */
export async function skipOccurrence(ruleId, date, skip = true) {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  if (!rule) return;
  const others = (rule.skipped || []).filter((d) => d !== date);
  await save([['put', 'recurring', { ...rule, skipped: skip ? [...others, date] : others }]]);
}

/** Liga um movimento a uma ocorrência (fica paga/recebida). */
export async function linkTx(tx, rule, date) {
  await save([['put', 'transactions', { ...tx, recurringId: rule.id, recurringDate: date }]]);
}

/** Desliga um movimento da recorrente: a ocorrência volta a ficar por marcar; o movimento fica. */
export async function unlinkTx(tx) {
  await save([['put', 'transactions', unlinked(tx)]]);
}

/** Uma sugestão que "não é": não volta a aparecer. */
export async function dismissRecurring(key) {
  STATE.recDismissed = [...new Set([...(STATE.recDismissed || []), key])];
  await DB.put('settings', { key: 'recDismissed', keys: STATE.recDismissed });
}

/** Guarda uma recorrente (`ops`: os movimentos que mudam com ela). */
export const saveRule = (rule, ops = []) => save([...ops, ['put', 'recurring', rule]]);
