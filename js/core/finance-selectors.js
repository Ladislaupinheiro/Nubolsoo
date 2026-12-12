/* =========================================================
   core/finance-selectors.js — Cálculos financeiros derivados do STATE (saldo, totais por mês, previsão do mês).
   ========================================================= */

import { monthItems } from './recurring.js';
import { currentMonthKey, daysInMonth, localISO, shiftMonth } from './format.js';
import { kilapeCash } from './kilapes.js';
import { savingsCash, totalSavings } from './savings.js';
import { STATE } from './state.js';

export function catColor(name, type) {
  const found = STATE.categories.find((c) => c.type === type && c.name === name);
  return found ? found.color : 'c0';
}

export function catList(type) { return STATE.categories.filter((c) => c.type === type); }

/* ----------------------- Consultas derivadas do estado ----------------------- */
export function txForMonth(key) { return STATE.transactions.filter((t) => t.date.slice(0, 7) === key); }

export function monthIncome(key) { return txForMonth(key).filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0); }

export function monthExpense(key) { return txForMonth(key).filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0); }

/** Saldo inicial de todas as contas + movimento líquido dos lançamentos (transferências somam zero). */
export function totalBalance() {
  const opening = STATE.accounts.reduce((s, a) => s + (a.openingBalance || 0), 0);
  return opening + STATE.transactions.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash();
}

/** Dinheiro que entrou/saiu das contas sem ser receita nem despesa: guardar/retirar das aplicações (Futuro) e kilapes
 *  (emprestar ou pedir emprestado, e os acertos). Opcionalmente só de uma conta e/ou até uma data. */
function movedCash(accountId, untilISO) {
  return savingsCash(accountId, untilISO) + kilapeCash(accountId, untilISO);
}

/** Saldo de uma conta: saldo inicial + lançamentos + transferências recebidas − enviadas. */
export function accountBalance(id) {
  const acc = STATE.accounts.find((a) => a.id === id);
  let bal = acc ? (acc.openingBalance || 0) : 0;
  STATE.transactions.forEach((t) => { if (t.accountId === id) bal += t.type === 'income' ? t.amount : -t.amount; });
  STATE.transfers.forEach((tr) => { if (tr.toId === id) bal += tr.amount; if (tr.fromId === id) bal -= tr.amount; });
  return bal + movedCash(id);
}

export function accountById(id) { return STATE.accounts.find((a) => a.id === id) || null; }

/** Património: contas + o que está guardado (Futuro). */
export function netWorth() { return totalBalance() + totalSavings(); }

function balanceUpToMonthEnd(key) {
  const opening = STATE.accounts.reduce((s, a) => s + (a.openingBalance || 0), 0);
  return opening + STATE.transactions
    .filter((t) => t.date.slice(0, 7) <= key)
    .reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash(null, key + '-31');
}

/** Património (contas + guardado) no fim de um mês. */
export function netWorthAtMonthEnd(key) { return balanceUpToMonthEnd(key) + totalSavings(key + '-31'); }

/** Ranking de categorias do mês, com variação % face ao mês anterior. */
export function categoryBreakdown(mKey) {
  const prevKey = shiftMonth(mKey, -1);
  const cur = {}, prev = {};
  txForMonth(mKey).filter((t) => t.type === 'expense').forEach((t) => { cur[t.category] = (cur[t.category] || 0) + t.amount; });
  txForMonth(prevKey).filter((t) => t.type === 'expense').forEach((t) => { prev[t.category] = (prev[t.category] || 0) + t.amount; });
  return Object.keys(cur)
    .map((cat) => {
      const value = cur[cat];
      const prevVal = prev[cat] || 0;
      const delta = prevVal > 0 ? Math.round(((value - prevVal) / prevVal) * 100) : null;
      return { cat, value, prevVal, delta, color: catColor(cat, 'expense') };
    })
    .sort((a, b) => b.value - a.value);
}

/** Previsão do saldo no último dia do mês: saldo atual − contas fixas por pagar + receitas fixas por receber
 *  − gastos variáveis (os que não vêm de regras recorrentes) ao ritmo médio diário até agora. */
export function monthForecast() {
  const mKey = currentMonthKey();
  const day = Math.max(1, Number(localISO().slice(8, 10)));
  const total = daysInMonth(mKey);
  const remaining = Math.max(0, total - day);
  const items = monthItems(mKey).filter((i) => !i.paid);
  const pendingOut = items.filter((i) => i.rule.type === 'expense').reduce((s, i) => s + i.rule.amount, 0);
  const pendingIn = items.filter((i) => i.rule.type === 'income').reduce((s, i) => s + i.rule.amount, 0);
  const variableSoFar = txForMonth(mKey).filter((t) => t.type === 'expense' && !t.recurringId).reduce((s, t) => s + t.amount, 0);
  const projVar = Math.round((variableSoFar / day) * remaining);
  const balance = totalBalance();
  return { balance, pendingOut, pendingIn, projVar, remaining, forecast: balance - pendingOut + pendingIn - projVar };
}

/** Saldo das contas no fim de um dia (YYYY-MM-DD). */
function balanceAt(iso) {
  const opening = STATE.accounts.reduce((s, a) => s + (a.openingBalance || 0), 0);
  return opening + STATE.transactions
    .filter((t) => t.date <= iso)
    .reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash(null, iso);
}

/** Saldo no fim de cada dia do mês até hoje: [fim do mês anterior, dia 1, …, hoje]. */
export function monthBalanceSeries(mKey) {
  const today = Number(localISO().slice(8, 10));
  const prevEnd = `${shiftMonth(mKey, -1)}-31`;
  const out = [balanceAt(prevEnd)];
  for (let d = 1; d <= today; d++) out.push(balanceAt(`${mKey}-${String(d).padStart(2, '0')}`));
  return out;
}
