/* =========================================================
   core/finance-selectors.js — Cálculos financeiros derivados do STATE (saldo, totais por mês, previsão do mês).
   ========================================================= */

import { monthItems } from './recurring.js';
import { currentMonthKey, daysInMonth, localISO, shiftMonth } from './format.js';
import { STATE } from './state.js';

export function catColor(name, type) {
  const found = STATE.categories.find((c) => c.type === type && c.name === name);
  return found ? found.color : '#8fa396';
}

export function catList(type) { return STATE.categories.filter((c) => c.type === type); }

/* ----------------------- Consultas derivadas do estado ----------------------- */
export function txForMonth(key) { return STATE.transactions.filter((t) => t.date.slice(0, 7) === key); }

export function monthIncome(key) { return txForMonth(key).filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0); }

export function monthExpense(key) { return txForMonth(key).filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0); }

/** Saldo inicial de todas as contas + movimento líquido dos lançamentos (transferências somam zero). */
export function totalBalance() {
  const opening = STATE.accounts.reduce((s, a) => s + (a.openingBalance || 0), 0);
  return opening + STATE.transactions.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + investmentCash();
}

/* ----------------------- Investimentos ----------------------- */
/** Efeito de um movimento no valor do ativo: aporte +, resgate −, rendimento com sinal (ganho ou perda). */
export function investmentMoveDelta(m) { return m.kind === 'resgate' ? -m.amount : m.amount; }

/** Efeito de um movimento no dinheiro da conta: aporte sai, resgate entra, rendimento não mexe na conta. */
function investmentMoveCash(m) { return !m.accountId ? 0 : m.kind === 'aporte' ? -m.amount : m.kind === 'resgate' ? m.amount : 0; }

/** Valor do ativo = valor inicial + movimentos (até uma data ISO, se dada). Compatível com registos antigos (campo value). */
export function investmentValue(inv, untilISO) {
  const base = inv.openingValue !== undefined ? inv.openingValue : (inv.value || 0);
  return base + (inv.moves || []).filter((m) => !untilISO || m.date <= untilISO).reduce((s, m) => s + investmentMoveDelta(m), 0);
}

/** Dinheiro que entrou/saiu das contas sem ser receita nem despesa: aportes/resgates de investimentos e kilapes
 *  (emprestar ou pedir emprestado, e os abatimentos). Opcionalmente só de uma conta e/ou até uma data. */
function investmentCash(accountId, untilISO) {
  let sum = 0;
  const ok = (accId, date) => (!accountId || accId === accountId) && (!untilISO || date <= untilISO);
  STATE.investments.forEach((inv) => (inv.moves || []).forEach((m) => { if (ok(m.accountId, m.date)) sum += investmentMoveCash(m); }));
  STATE.debts.forEach((d) => {
    // Ao criar: emprestei (sai dinheiro) / pedi emprestado (entra dinheiro).
    if (d.accountId && ok(d.accountId, d.createdAt || '')) sum += d.direction === 'devo' ? d.originalAmount : -d.originalAmount;
  });
  STATE.debtPayments.forEach((p) => {
    if (!p.accountId || !ok(p.accountId, p.date)) return;
    const d = STATE.debts.find((x) => x.id === p.debtId);
    if (d) sum += d.direction === 'devo' ? -p.amount : p.amount;
  });
  return sum;
}

/** Saldo de uma conta: saldo inicial + lançamentos + transferências recebidas − enviadas. */
export function accountBalance(id) {
  const acc = STATE.accounts.find((a) => a.id === id);
  let bal = acc ? (acc.openingBalance || 0) : 0;
  STATE.transactions.forEach((t) => { if (t.accountId === id) bal += t.type === 'income' ? t.amount : -t.amount; });
  STATE.transfers.forEach((tr) => { if (tr.toId === id) bal += tr.amount; if (tr.fromId === id) bal -= tr.amount; });
  return bal + investmentCash(id);
}

export function accountById(id) { return STATE.accounts.find((a) => a.id === id) || null; }

export function totalInvestments(untilISO) { return STATE.investments.reduce((s, i) => s + investmentValue(i, untilISO), 0); }

export function netWorth() { return totalBalance() + totalInvestments(); }

export function balanceUpToMonthEnd(key) {
  const opening = STATE.accounts.reduce((s, a) => s + (a.openingBalance || 0), 0);
  return opening + STATE.transactions
    .filter((t) => t.date.slice(0, 7) <= key)
    .reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + investmentCash(null, key + '-31');
}

/** Património (contas + investimentos) no fim de um mês. */
export function netWorthAtMonthEnd(key) { return balanceUpToMonthEnd(key) + totalInvestments(key + '-31'); }

/** Custos fixos por mês: soma das regras ativas de despesa, normalizadas para mensal (semanal ×52/12, anual ÷12). */
export function totalFixedExpenses() {
  const f = { monthly: 1, weekly: 52 / 12, yearly: 1 / 12 };
  return STATE.recurring.filter((r) => r.type === 'expense' && r.active !== false).reduce((s, r) => s + r.amount * (f[r.frequency] || 1), 0);
}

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
      return { cat, value, prevVal, delta, color: catColor(cat, 'expense'), budget: STATE.budgets[cat] || 0 };
    })
    .sort((a, b) => b.value - a.value);
}

/* ----------------------- Metas ----------------------- */
/** Quanto já está guardado: valor manual, saldo de uma conta ou valor de um investimento (campo source). */
export function goalCurrent(g) {
  if (g.source && g.source.startsWith('acc:')) {
    const id = g.source.slice(4);
    return STATE.accounts.some((a) => a.id === id) ? accountBalance(id) : (g.current || 0);
  }
  if (g.source && g.source.startsWith('inv:')) {
    const inv = STATE.investments.find((i) => i.id === g.source.slice(4));
    return inv ? investmentValue(inv) : (g.current || 0);
  }
  return g.current || 0;
}

/** Nome do que alimenta a meta, ou null se for manual / já não existir. */
export function goalSourceName(g) {
  if (!g.source) return null;
  if (g.source.startsWith('acc:')) { const a = accountById(g.source.slice(4)); return a ? a.name : null; }
  const inv = STATE.investments.find((i) => i.id === g.source.slice(4));
  return inv ? inv.name : null;
}

/** Quanto guardar por mês para chegar ao prazo (null sem prazo, 0 se já cumprida ou prazo ultrapassado). */
export function goalMonthlyNeeded(g) {
  const remaining = g.target - goalCurrent(g);
  if (remaining <= 0 || !g.deadline) return null;
  const now = currentMonthKey();
  const months = (Number(g.deadline.slice(0, 4)) - Number(now.slice(0, 4))) * 12 + Number(g.deadline.slice(5, 7)) - Number(now.slice(5, 7));
  return Math.ceil(remaining / Math.max(1, months));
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
