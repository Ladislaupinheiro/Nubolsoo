/* =========================================================
   core/balances.js — Quanto há em cada conta, no total e no património (as análises do mês e do ano estão em analysis.js).
   ========================================================= */

import { localISO, pad, shiftMonth } from './dates.js';
import { KIND_SIGN } from './kilapes.js';
import { fromState } from './memo.js';
import { r2 } from './num.js';
import { potById, potMovesValue } from './savings.js';
import { STATE } from './state.js';

/* ----------------------- Consultas derivadas do estado ----------------------- */

/**
 * O dinheiro que entrou e saiu, somado dia a dia: por conta, e em ALL no conjunto (sem as transferências, que lá somam
 * zero). Conta receitas e despesas (menos o apoio de antes de usar a app, offBook), guardar e retirar das aplicações
 * (Futuro) e kilapes (emprestar ou pedir emprestado, e os acertos; perdoar repõe o que o apoio ligado tira).
 * Cada linha: { days: [as datas com movimento, por ordem], sums: [o total até ao fim de cada uma] }.
 */
const cashLines = fromState(['transactions', 'transfers', 'savingMoves', 'kilapes'], () => {
  const byDay = new Map([[ALL, new Map()]]);
  const add = (id, date, cash) => {
    if (!byDay.has(id)) byDay.set(id, new Map());
    const days = byDay.get(id);
    days.set(date, (days.get(date) || 0) + cash);
  };
  const both = (id, date, cash) => { add(ALL, date, cash); if (id) add(id, date, cash); };
  STATE.transactions.forEach((t) => { if (!t.offBook) both(t.accountId, t.date, t.type === 'income' ? t.amount : -t.amount); });
  STATE.savingMoves.forEach((m) => { if (m.accountId && m.kind !== 'value') both(m.accountId, m.date, m.kind === 'in' ? -m.amount : m.amount); });
  STATE.kilapes.forEach((k) => { if (k.accountId) both(k.accountId, k.date, -KIND_SIGN[k.kind] * k.amount); });
  STATE.transfers.forEach((tr) => { add(tr.toId, tr.date, tr.amount); add(tr.fromId, tr.date, -tr.amount); });
  return new Map([...byDay].map(([id, map]) => {
    const days = [...map.keys()].sort();
    let sum = 0;
    return [id, { days, sums: days.map((d) => { sum += map.get(d); return sum; }) }];
  }));
});
const ALL = Symbol('todas');

/** O que entrou e saiu de uma conta (ou de ALL), sem o saldo inicial nem a aplicação que lá vive, até uma data se dada. */
function cashOf(id, untilISO) {
  const line = cashLines().get(id);
  if (!line) return 0;
  let lo = 0, hi = line.days.length; // quantos dias até à data (procura a meio, a lista está por ordem)
  if (untilISO) while (lo < hi) { const mid = (lo + hi) >> 1; if (line.days[mid] <= untilISO) lo = mid + 1; else hi = mid; }
  return hi ? r2(line.sums[hi - 1]) : 0;
}

/* ----------------------- Contas onde vive uma aplicação ----------------------- */
/* Uma aplicação do Futuro pode estar numa conta tua (holdIn: ex.: a Reserva no Bic). Essa conta deixa de contar no
   dinheiro disponível e o saldo dela passa a ser o valor da aplicação (com o que lá guardaste e retiraste);
   no património conta uma só vez, pela aplicação. */

/** A aplicação que vive nesta conta, ou null. */
export function holdingPot(accountId) { return accountId ? STATE.savings.find((p) => p.holdIn === accountId) || null : null; }
export const isHolding = (accountId) => !!holdingPot(accountId);
/** As contas do dia a dia (sem as que guardam uma aplicação); `keep` mantém uma (a do registo que editas). */
export function dailyAccounts(keep) { return STATE.accounts.filter((a) => a.id === keep || !isHolding(a.id)); }

/**
 * O saldo inicial de uma conta. Ao registar o que já passou, a conta tem uma âncora ({ date, balance }): o saldo que
 * disseste ter no fim desse dia. O que registas até esse dia já lá estava: conta a história, mas não mexe no saldo de
 * hoje (o saldo inicial é o que falta para lá chegar).
 */
export function openingOf(acc) {
  if (!acc) return 0;
  if (!acc.anchor) return acc.openingBalance || 0;
  return r2(acc.anchor.balance - cashOf(acc.id, acc.anchor.date));
}
const openingTotal = () => STATE.accounts.reduce((s, a) => s + openingOf(a), 0);

/** O saldo de uma conta só pelo que lá se registou (sem a aplicação que lá vive), até uma data se dada. */
export function ownBalance(id, untilISO) {
  return openingOf(STATE.accounts.find((a) => a.id === id)) + cashOf(id, untilISO);
}
/** O que está nas contas que guardam aplicações (já conta no Futuro). */
const heldCash = (untilISO) => STATE.accounts.reduce((s, a) => (isHolding(a.id) ? s + ownBalance(a.id, untilISO) : s), 0);

/** Dinheiro disponível (até uma data, se dada): saldo inicial das contas + tudo o que entrou e saiu, sem as contas que guardam aplicações. */
export const totalBalance = (untilISO) => openingTotal() + cashOf(ALL, untilISO) - heldCash(untilISO);

/** Saldo de uma conta: saldo inicial + lançamentos + transferências recebidas − enviadas (+ a aplicação que lá vive). */
export function accountBalance(id) {
  const pot = holdingPot(id);
  return ownBalance(id) + (pot ? potMovesValue(pot.id) : 0);
}

export function accountById(id) { return STATE.accounts.find((a) => a.id === id) || null; }

/** Património (contas + guardado) no fim de um mês. */
export function netWorthAtMonthEnd(key) { return totalBalance(key + '-31') + totalSavings(key + '-31'); }

/** Saldo no fim de cada dia do mês até hoje: [fim do mês anterior, dia 1, …, hoje]. */
export function monthBalanceSeries(mKey) {
  const today = Number(localISO().slice(8, 10));
  const prevEnd = `${shiftMonth(mKey, -1)}-31`;
  const out = [totalBalance(prevEnd)];
  for (let d = 1; d <= today; d++) out.push(totalBalance(`${mKey}-${pad(d)}`));
  return out;
}

/** Uma aplicação numa conta tua (holdIn): vale o saldo dessa conta. */
export const heldIn = (potId) => { const p = potById(potId); return p && p.holdIn && STATE.accounts.some((a) => a.id === p.holdIn) ? p.holdIn : null; };

/** Valor da aplicação (até uma data ISO, se dada). Numa conta tua, conta também o que lá registaste. */
export function potValue(potId, untilISO) {
  const acc = heldIn(potId);
  return r2(potMovesValue(potId, untilISO) + (acc ? ownBalance(acc, untilISO) : 0));
}

/** Total guardado e investido em todas as aplicações. */
export function totalSavings(untilISO) { return r2(STATE.savings.reduce((s, p) => s + potValue(p.id, untilISO), 0)); }

/** A conta já aparece em algum registo? (aí não se pode apagar) */
export const accountInUse = (id) => STATE.transfers.some((x) => x.fromId === id || x.toId === id)
  || [STATE.transactions, STATE.recurring, STATE.kilapes, STATE.savingMoves].some((list) => list.some((x) => x.accountId === id));
