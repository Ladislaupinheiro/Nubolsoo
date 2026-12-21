/* =========================================================
   core/past.js — Registar o que já passou (quem começa o app com movimentos de antes para pôr em dia).
   Ao ligar, o saldo de cada conta no fim de ontem fica fixo (`anchor` na conta, ver openingOf em finance-selectors):
   o que registas com data até esse dia conta nas análises e no histórico, mas não mexe no saldo de hoje.
   Ao terminar ("Já registei tudo"), a âncora passa a saldo inicial normal e tudo volta a ser como sempre.
   Em settings 'past': { on, since (o dia em que ligou), until (o último dia que já estava no saldo) }.
   ========================================================= */

import { addDays } from './kilapes.js';
import { todayISO } from './format.js';
import { openingOf, ownBalance } from './finance-selectors.js';
import { STATE } from './state.js';

const r2 = (v) => Math.round(v * 100) / 100;

/** Está a registar o que já passou? */
export const pastOn = () => !!(STATE.past && STATE.past.on);
/** O último dia que já estava no saldo (ontem, quando ligou). */
const pastUntil = () => (pastOn() ? STATE.past.until : null);

/** A âncora de uma conta nova criada enquanto se regista o passado: o saldo que indicas é o de agora. */
export const newAnchor = (balance, today = todayISO()) => ({ date: addDays(today, -1), balance: r2(balance) });

/** As gravações para ligar: cada conta fica com o saldo de ontem fixo. */
export function startPastOps(today = todayISO()) {
  const until = addDays(today, -1);
  return [
    ...STATE.accounts.filter((a) => !a.anchor).map((a) => ['put', 'accounts', { ...a, anchor: { date: until, balance: r2(ownBalance(a.id, until)) } }]),
    ['put', 'settings', { key: 'past', on: true, since: today, until }]
  ];
}

/** A conta sem âncora: o saldo inicial passa a ser o que a âncora dava (os saldos não mudam). */
export function frozen(acc) {
  if (!acc || !acc.anchor) return acc;
  const { anchor, ...rest } = acc;
  return { ...rest, openingBalance: openingOf(acc) };
}

/** As gravações para terminar: as âncoras passam a saldos iniciais. */
export function endPastOps() {
  return [
    ...STATE.accounts.filter((a) => a.anchor).map((a) => ['put', 'accounts', frozen(a)]),
    ['put', 'settings', { ...(STATE.past || {}), key: 'past', on: false, ended: todayISO() }]
  ];
}

/** O que já registaste de antes: quantos movimentos e desde quando. */
export function pastSummary() {
  const until = pastUntil();
  if (!until) return { n: 0, from: null };
  const dates = [...STATE.transactions.filter((t) => t.kind !== 'adjust'), ...STATE.transfers].map((x) => x.date).filter((d) => d <= until);
  return { n: dates.length, from: dates.length ? dates.reduce((a, b) => (b < a ? b : a)) : null };
}
