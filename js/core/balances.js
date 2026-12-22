/* =========================================================
   core/balances.js — Quanto há em cada conta, no total e no património (as análises do mês e do ano estão em analysis.js).
   ========================================================= */

import { localISO, pad, shiftMonth } from './dates.js';
import { kilapeCash } from './kilapes.js';
import { r2 } from './num.js';
import { potById, potMovesValue, savingsCash } from './savings.js';
import { STATE } from './state.js';

/* ----------------------- Consultas derivadas do estado ----------------------- */

/** Movimentos que mexem no saldo das contas: todos menos o apoio de antes de usar a app (offBook). */
const onBook = () => STATE.transactions.filter((t) => !t.offBook);

/* ----------------------- Contas onde vive uma aplicação ----------------------- */
/* Uma aplicação do Futuro pode estar numa conta tua (holdIn: ex.: a Reserva no Bic). Essa conta deixa de contar no
   dinheiro disponível e o saldo dela passa a ser o valor da aplicação (com o que lá guardaste e retiraste);
   no património conta uma só vez, pela aplicação. */

/** A aplicação que vive nesta conta, ou null. */
export function holdingPot(accountId) { return accountId ? STATE.savings.find((p) => p.holdIn === accountId) || null : null; }
export const isHolding = (accountId) => !!holdingPot(accountId);
/** As contas do dia a dia (sem as que guardam uma aplicação); `keep` mantém uma (a do registo que editas). */
export function dailyAccounts(keep) { return STATE.accounts.filter((a) => a.id === keep || !isHolding(a.id)); }

/** O que entrou e saiu de uma conta (sem o saldo inicial nem a aplicação que lá vive), até uma data se dada. */
function ownCash(id, untilISO) {
  let bal = 0;
  const by = (d) => !untilISO || d <= untilISO;
  onBook().forEach((t) => { if (t.accountId === id && by(t.date)) bal += t.type === 'income' ? t.amount : -t.amount; });
  STATE.transfers.forEach((tr) => { if (!by(tr.date)) return; if (tr.toId === id) bal += tr.amount; if (tr.fromId === id) bal -= tr.amount; });
  return bal + movedCash(id, untilISO);
}

/**
 * O saldo inicial de uma conta. Ao registar o que já passou, a conta tem uma âncora ({ date, balance }): o saldo que
 * disseste ter no fim desse dia. O que registas até esse dia já lá estava: conta a história, mas não mexe no saldo de
 * hoje (o saldo inicial é o que falta para lá chegar).
 */
export function openingOf(acc) {
  if (!acc) return 0;
  if (!acc.anchor) return acc.openingBalance || 0;
  return r2(acc.anchor.balance - ownCash(acc.id, acc.anchor.date));
}
const openingTotal = () => STATE.accounts.reduce((s, a) => s + openingOf(a), 0);

/** O saldo de uma conta só pelo que lá se registou (sem a aplicação que lá vive), até uma data se dada. */
export function ownBalance(id, untilISO) {
  return openingOf(STATE.accounts.find((a) => a.id === id)) + ownCash(id, untilISO);
}
/** O que está nas contas que guardam aplicações (já conta no Futuro). */
const heldCash = (untilISO) => STATE.accounts.reduce((s, a) => (isHolding(a.id) ? s + ownBalance(a.id, untilISO) : s), 0);

/** Dinheiro disponível: saldo inicial das contas + lançamentos (transferências somam zero), sem as contas que guardam aplicações. */
export function totalBalance() {
  const opening = openingTotal();
  return opening + onBook().reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash() - heldCash();
}

/** Dinheiro que entrou/saiu das contas sem ser receita nem despesa: guardar/retirar das aplicações (Futuro) e kilapes
 *  (emprestar ou pedir emprestado, e os acertos). Opcionalmente só de uma conta e/ou até uma data. */
function movedCash(accountId, untilISO) {
  return savingsCash(accountId, untilISO) + kilapeCash(accountId, untilISO);
}

/** Saldo de uma conta: saldo inicial + lançamentos + transferências recebidas − enviadas (+ a aplicação que lá vive). */
export function accountBalance(id) {
  const pot = holdingPot(id);
  return ownBalance(id) + (pot ? potMovesValue(pot.id) : 0);
}

export function accountById(id) { return STATE.accounts.find((a) => a.id === id) || null; }

function balanceUpToMonthEnd(key) {
  const opening = openingTotal();
  return opening + onBook()
    .filter((t) => t.date.slice(0, 7) <= key)
    .reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash(null, key + '-31') - heldCash(key + '-31');
}

/** Património (contas + guardado) no fim de um mês. */
export function netWorthAtMonthEnd(key) { return balanceUpToMonthEnd(key) + totalSavings(key + '-31'); }

/** Saldo das contas no fim de um dia (YYYY-MM-DD). */
function balanceAt(iso) {
  const opening = openingTotal();
  return opening + onBook()
    .filter((t) => t.date <= iso)
    .reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash(null, iso) - heldCash(iso);
}

/** Saldo no fim de cada dia do mês até hoje: [fim do mês anterior, dia 1, …, hoje]. */
export function monthBalanceSeries(mKey) {
  const today = Number(localISO().slice(8, 10));
  const prevEnd = `${shiftMonth(mKey, -1)}-31`;
  const out = [balanceAt(prevEnd)];
  for (let d = 1; d <= today; d++) out.push(balanceAt(`${mKey}-${pad(d)}`));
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
