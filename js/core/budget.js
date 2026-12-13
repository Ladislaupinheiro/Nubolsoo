/* =========================================================
   core/budget.js — Orçamento como plano do mês.
   • Um plano (store 'budgetPlans', chave = mês 'YYYY-MM') guarda um limite por categoria.
     Vale a partir desse mês até haver outro mais recente: mudar o plano não reescreve meses passados.
   • O plano é para o DIA A DIA: as despesas que não são recorrentes, sem acertos de saldo e sem o apoio
     de antes de usar a app. As recorrentes (renda, internet…) estão na aba Recorrentes.
   • O ritmo compara o gasto com a fração do mês já passada; monthPace diz para onde se vai a este ritmo.
   ========================================================= */

import { ADJUST_CAT } from './constants.js';
import { catList, txForMonth } from './finance-selectors.js';
import { currentMonthKey, daysInMonth, formatKz, shiftMonth, todayISO } from './format.js';
import { norm } from './ledger.js';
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

/* Uma conta paga antes de haver a regra (mesma categoria e descrição de uma recorrente de saída) também é recorrente:
   sem isto, a renda dos meses antigos entrava na média do dia a dia e no histórico do plano. */
const billKey = (cat, desc) => `${cat}|${norm(desc).trim()}`;
const billKeys = () => new Set(STATE.recurring.filter((r) => r.type === 'expense' && (r.description || '').trim()).map((r) => billKey(r.category, r.description)));

/** Conta para o plano: despesa do dia a dia (não recorrente, não acerto, não apoio de antes da app). */
const isDaily = (t, bills) => t.type === 'expense' && !t.recurringId && t.kind !== 'adjust' && t.category !== ADJUST_CAT && !t.offBook
  && !bills.has(billKey(t.category, t.description));

/** Gasto do dia a dia por categoria num mês. */
export function variableSpend(mKey) {
  const out = {}, bills = billKeys();
  txForMonth(mKey).forEach((t) => { if (isDaily(t, bills)) out[t.category] = round2((out[t.category] || 0) + t.amount); });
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

/**
 * O mês dia a dia e para onde vai a este ritmo.
 *   cum: gasto do dia a dia acumulado no fim de cada dia, até hoje (o mês todo nos passados);
 *        o que está registado com data depois de hoje conta hoje, para bater com o total;
 *   rate: média por dia até hoje · proj: onde acaba o mês a este ritmo (só no mês atual);
 *   crossDay: o dia em que, a este ritmo, passa o plano · overDay: o dia em que já passou.
 */
export function monthPace(mKey, total, today = todayISO()) {
  const cur = today.slice(0, 7);
  const dim = daysInMonth(mKey);
  const tDay = mKey < cur ? dim : mKey > cur ? 0 : Number(today.slice(8, 10));
  const byDay = new Array(dim).fill(0);
  const bills = billKeys();
  txForMonth(mKey).forEach((t) => { if (isDaily(t, bills)) byDay[Math.min(Number(t.date.slice(8, 10)), tDay || 1) - 1] += t.amount; });
  const cum = [];
  byDay.slice(0, tDay).forEach((v, i) => cum.push(round2((cum[i - 1] || 0) + v)));
  const spent = cum.length ? cum[cum.length - 1] : 0;
  const rate = tDay ? spent / tDay : 0;
  const live = mKey === cur;
  const proj = live ? round2(spent + rate * (dim - tDay)) : null;
  const overIdx = total > 0 ? cum.findIndex((v) => v > total) : -1;
  const crossDay = live && total > 0 && spent <= total && proj > total ? Math.min(dim, tDay + Math.ceil((total - spent) / rate)) : null;
  return { dim, tDay, cum, spent, rate, proj, crossDay, overDay: overIdx >= 0 ? overIdx + 1 : null };
}

/** O gasto do dia a dia e o plano de cada um dos últimos n meses (o mais antigo primeiro). */
export function planHistory(mKey, n = 6) {
  return Array.from({ length: n }, (_, i) => shiftMonth(mKey, i - n + 1)).map((k) => {
    const spent = round2(Object.values(variableSpend(k)).reduce((s, v) => s + v, 0));
    return { key: k, spent, plan: planFor(k) ? planTotal(limitsFor(k)) : 0 };
  });
}

/** Média do gasto variável por categoria nos 3 meses anteriores com movimentos, arredondada a 1.000 Kz. */
export function suggestedLimits(mKey) {
  const months = [1, 2, 3].map((i) => shiftMonth(mKey, -i)).filter((k) => txForMonth(k).length);
  const sums = {};
  months.forEach((k) => Object.entries(variableSpend(k)).forEach(([c, v]) => { sums[c] = (sums[c] || 0) + v; }));
  const out = {};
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
