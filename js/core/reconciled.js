/* =========================================================
   core/reconciled.js — Contas conferidas: que mudanças fazem o saldo conferido deixar de bater, e as gravações que o tiram.
   ========================================================= */

import { todayISO } from './dates.js';
import { STATE } from './state.js';

/** As contas conferidas em algum dos `moves` (sem repetir). O que gastas hoje depois de conferires hoje é normal: não conta. */
export function reconciledHits(moves) {
  const hit = [], today = todayISO();
  moves.forEach((m) => {
    if (m.fresh && m.date === today) return;
    const a = reconciledAccount(m.accountId, m.date);
    if (a && !hit.includes(a)) hit.push(a);
  });
  return hit;
}

/** As gravações que tiram o "conferido" a essas contas. */
export const uncheckOps = (hit) => hit.map((a) => { const rest = { ...a }; delete rest.checkedAt; return ['put', 'accounts', rest]; });

/**
 * A conta, se o dia `date` já estiver dentro do que foi conferido nela (até checkedAt, inclusive): mexer num
 * movimento desse dia ou de antes faz o saldo conferido deixar de bater. Senão, null.
 */
export function reconciledAccount(accountId, date) {
  const a = STATE.accounts.find((x) => x.id === accountId);
  return a && a.checkedAt && date && date <= a.checkedAt ? a : null;
}
