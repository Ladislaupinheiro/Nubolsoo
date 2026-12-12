/* =========================================================
   core/budget.js — Orçamento como plano do mês.
   • Um plano (store 'budgetPlans', chave = mês 'YYYY-MM') guarda um limite por categoria.
     Vale a partir desse mês até haver outro mais recente: mudar o plano não reescreve meses passados.
   • O plano é para os gastos VARIÁVEIS (os que não vêm de contas fixas). As contas fixas
     (renda, internet…) aparecem à parte, já reservadas.
   • O ritmo compara o gasto com a fração do mês já passada.
   ========================================================= */

import { ADJUST_CAT } from './constants.js';
import { catList, txForMonth } from './finance-selectors.js';
import { currentMonthKey, daysInMonth, formatKz, shiftMonth, todayISO } from './format.js';
import { monthItems } from './recurring.js';
import { STATE } from './state.js';

const round2 = (v) => Math.round(v * 100) / 100;

/** Plano em vigor num mês (o mais recente com mês ≤ mKey), ou null. */
export function planFor(mKey) {
  let best = null;
  STATE.budgetPlans.forEach((p) => { if (p.month <= mKey && (!best || p.month > best.month)) best = p; });
  return best;
}

export function limitsFor(mKey) {
  const p = planFor(mKey);
  return p ? p.limits || {} : {};
}

export const planTotal = (limits) => Object.values(limits).reduce((s, v) => s + (v > 0 ? v : 0), 0);

/** Gasto variável (sem contas fixas) por categoria num mês. */
export function variableSpend(mKey) {
  const out = {};
  txForMonth(mKey).forEach((t) => { if (t.type === 'expense' && !t.recurringId) out[t.category] = round2((out[t.category] || 0) + t.amount); });
  return out;
}

/** Fração do mês já vivida (inclui hoje): 1 nos meses passados, 0 nos futuros. */
export function monthProgress(mKey) {
  const cur = currentMonthKey();
  if (mKey < cur) return 1;
  if (mKey > cur) return 0;
  return Number(todayISO().slice(8, 10)) / daysInMonth(mKey);
}

/** Dias que faltam, contando com hoje (0 nos meses passados). */
export function daysLeft(mKey) {
  const cur = currentMonthKey();
  if (mKey < cur) return 0;
  if (mKey > cur) return daysInMonth(mKey);
  return daysInMonth(mKey) - Number(todayISO().slice(8, 10)) + 1;
}

/** over: passou o limite · ahead: a gastar mais depressa do que o mês avança · ok. */
export function paceStatus(spent, limit, progress) {
  if (limit <= 0) return 'none';
  if (spent > limit) return 'over';
  // Margem de 5 %: com a barra visivelmente à frente do traço de "hoje", a etiqueta já não diz "Vais a tempo".
  if (progress < 1 && spent > limit * 0.25 && spent > limit * progress * 1.05) return 'ahead';
  return 'ok';
}

/** Tudo o que o ecrã de orçamento precisa para um mês. */
export function budgetOverview(mKey) {
  const limits = limitsFor(mKey);
  const spend = variableSpend(mKey);
  const progress = monthProgress(mKey);
  const names = new Set([...catList('expense').map((c) => c.name), ...Object.keys(spend), ...Object.keys(limits)]);
  const rows = [...names].map((name) => {
    const limit = limits[name] > 0 ? limits[name] : 0;
    const spent = spend[name] || 0;
    return { name, limit, spent, left: round2(limit - spent), pct: limit > 0 ? (spent / limit) * 100 : null, status: paceStatus(spent, limit, progress) };
  });
  const total = planTotal(limits);
  const spentAll = round2(Object.values(spend).reduce((s, v) => s + v, 0));
  const outside = round2(rows.filter((r) => !r.limit).reduce((s, r) => s + r.spent, 0));
  const left = round2(total - spentAll);
  const dl = daysLeft(mKey);
  const perDay = dl > 0 && left > 0 ? Math.floor(left / dl / 100) * 100 : 0;
  return { hasPlan: !!planFor(mKey), limits, total, spentAll, outside, left, perDay, daysLeft: dl, progress, status: paceStatus(spentAll, total, progress), rows };
}

/** Contas fixas (despesas recorrentes) do mês: pagas e por pagar. */
export function fixedOverview(mKey) {
  const items = monthItems(mKey).filter((i) => i.rule.type === 'expense').map((i) => {
    const tx = i.paid ? STATE.transactions.find((t) => t.recurringId === i.rule.id && t.recurringDate === i.date) : null;
    return { ...i, amount: tx ? tx.amount : i.rule.amount };
  });
  const total = round2(items.reduce((s, i) => s + i.amount, 0));
  const pending = round2(items.filter((i) => !i.paid).reduce((s, i) => s + i.amount, 0));
  return { items, total, pending, pendingCount: items.filter((i) => !i.paid).length };
}

/** Média do gasto variável por categoria nos 3 meses anteriores com movimentos, arredondada a 1.000 Kz. */
export function suggestedLimits(mKey) {
  const months = [1, 2, 3].map((i) => shiftMonth(mKey, -i)).filter((k) => txForMonth(k).length);
  const sums = {};
  months.forEach((k) => Object.entries(variableSpend(k)).forEach(([c, v]) => { sums[c] = (sums[c] || 0) + v; }));
  const out = {};
  delete sums[ADJUST_CAT]; // não se planeia um limite para correções
  Object.entries(sums).forEach(([c, v]) => { const avg = v / months.length; if (avg > 0) out[c] = Math.ceil(avg / 1000) * 1000; });
  return out;
}

/** Gasto e limite de uma categoria nos últimos n meses (o mais antigo primeiro). */
export function categoryHistory(name, mKey, n = 6) {
  return Array.from({ length: n }, (_, i) => shiftMonth(mKey, i - n + 1))
    .map((k) => ({ month: k, spent: variableSpend(k)[name] || 0, limit: limitsFor(k)[name] || 0 }));
}

/** Guarda o plano de um mês (vale a partir dele). */
export async function savePlan(mKey, limits) {
  const clean = {};
  Object.entries(limits).forEach(([c, v]) => { if (v > 0) clean[c] = v; });
  await DB.put('budgetPlans', { month: mKey, limits: clean });
}

/**
 * Aviso ao registar um gasto: compara o gasto da categoria antes e depois.
 * Devolve uma frase quando se passa 80 % ou 100 % do limite (ou do plano todo), senão null.
 */
export function budgetAlert(category, mKey, before, after) {
  const limits = limitsFor(mKey);
  const limit = limits[category] || 0;
  if (limit > 0) {
    if (before <= limit && after > limit) return `${category}: passaste o limite em ${formatKz(after - limit)}`;
    if (before < limit * 0.8 && after >= limit * 0.8) return `${category}: já usaste ${Math.round((after / limit) * 100)}% do limite`;
    return null;
  }
  const total = planTotal(limits);
  if (total > 0) {
    const all = Object.values(variableSpend(mKey)).reduce((s, v) => s + v, 0);
    const prev = all - (after - before);
    if (prev <= total && all > total) return `Passaste o plano do mês em ${formatKz(all - total)}`;
  }
  return null;
}
