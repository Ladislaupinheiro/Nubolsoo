/* =========================================================
   core/tx.js — Receitas e despesas (store 'transactions'): o que conta como gasto ou receita, e a ordem em que nasceram.
   ========================================================= */

import { fromState, groupBy } from './memo.js';
import { STATE } from './state.js';

/**
 * Quando um registo foi criado (ISO), para ordenar os do mesmo dia: pela data de criação ou, nos movimentos, pela hora
 * que o próprio id leva no início (DB.uid).
 */
export function bornAt(rec) {
  if (rec.createdAt && rec.createdAt.length > 10) return rec.createdAt;
  const ms = String(rec.id).length >= 12 ? parseInt(String(rec.id).slice(0, 8), 36) : 0;
  return ms > 1.6e12 && ms < 2.8e12 ? new Date(ms).toISOString() : rec.createdAt || String(rec.id);
}

/** Um gasto que conta (despesa, sem acertos, sem o apoio de um kilape perdoado nem o de antes do app). */
export const isSpend = (t) => t.type === 'expense' && t.kind !== 'adjust' && !t.forgiveId && !t.offBook;

/** Uma receita que conta (sem acertos). */
export const isEarning = (t) => t.type === 'income' && t.kind !== 'adjust';

const byMonth = fromState(['transactions'], () => groupBy(STATE.transactions, (t) => t.date.slice(0, 7)));
export const txForMonth = (key) => (byMonth().get(key) || []).slice();
/** Acertos de saldo (kind 'adjust'): mexem no saldo, mas não são receita nem despesa. */
export const isAdjust = (t) => t.kind === 'adjust';
