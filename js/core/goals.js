/* =========================================================
   core/goals.js — Futuro, as contas: quanto há em cada pilar, o estado e a previsão das metas, o ritmo a que guardas,
   os avisos e a reserva. Os registos (metas, aplicações, movimentos) estão em savings.js.
   ========================================================= */

import { fullMonthsBefore } from './analysis.js';
import { heldIn, ownBalance, potValue } from './balances.js';
import { currentMonthKey, daysBetween, shiftMonth, shortDate, todayISO } from './dates.js';
import { r2 } from './num.js';
import { byRecent, goalOfPot, investType, maturityDays, MOVE_SIGN, potPillar, potsOfGoal, potsOfPillar, potYields } from './savings.js';
import { STATE } from './state.js';
import { isSpend } from './tx.js';

/** Quanto há hoje em cada pilar e no total. */
export function pillarTotals() {
  const out = { reserve: 0, saving: 0, invest: 0 };
  STATE.savings.forEach((p) => { out[potPillar(p)] += potValue(p.id); });
  Object.keys(out).forEach((k) => { out[k] = r2(out[k]); });
  return { ...out, total: r2(out.reserve + out.saving + out.invest) };
}

/** O Investimento: quanto vale, quanto puseste, quanto rendeu (ao todo, em % e este ano). */
export function investSummary() {
  const pots = potsOfPillar('invest');
  const st = pots.map((p) => potStats(p.id));
  const sum = (f) => r2(st.reduce((s, x) => s + f(x), 0));
  const contributed = sum((x) => x.contributed), gain = sum((x) => x.gain);
  return { pots, value: sum((x) => x.value), contributed, gain, yearGain: sum((x) => x.yearGain), gainPct: contributed > 0 ? (gain / contributed) * 100 : null };
}

/** Quanto entrou (guardado − retirado), quanto rendeu, em % e este ano. */
export function potStats(potId) {
  const year = todayISO().slice(0, 4);
  let contributed = 0, gain = 0, yearGain = 0;
  STATE.savingMoves.forEach((m) => {
    if (m.potId !== potId) return;
    if (m.kind === 'value') { gain += m.amount; if (m.date.startsWith(year)) yearGain += m.amount; } else contributed += MOVE_SIGN[m.kind] * m.amount;
  });
  const acc = heldIn(potId);
  if (acc) contributed += ownBalance(acc);
  return { value: r2(contributed + gain), contributed: r2(contributed), gain: r2(gain), yearGain: r2(yearGain), gainPct: contributed > 0 ? gain / contributed * 100 : null };
}

/** Rendimento mensal estimado (bruto) a partir da taxa anual. */
export function monthlyYield(pot) {
  return potYields(pot) && pot.rate > 0 ? Math.round(potValue(pot.id) * pot.rate / 100 / 12) : null;
}

/** Valor de uma meta: soma das aplicações ligadas. */
export function goalValue(goal) { return r2(potsOfGoal(goal.id).reduce((s, p) => s + potValue(p.id), 0)); }

/** Movimentos de todas as aplicações de uma meta, do mais recente para o mais antigo. */
export function goalMoves(goal) {
  const ids = new Set(potsOfGoal(goal.id).map((p) => p.id));
  return STATE.savingMoves.filter((m) => ids.has(m.potId)).sort(byRecent);
}

/** Meses inteiros que faltam até uma data (mínimo 1). */
function monthsUntil(iso) {
  const now = currentMonthKey();
  return Math.max(1, (Number(iso.slice(0, 4)) - Number(now.slice(0, 4))) * 12 + Number(iso.slice(5, 7)) - Number(now.slice(5, 7)));
}

/**
 * Estado de uma meta:
 *   done    — chegou ao objetivo
 *   late    — o prazo passou e ainda falta
 *   behind  — com prazo, mas abaixo do ritmo necessário (linha reta entre a criação e o prazo)
 *   ontrack — com prazo e ao ritmo certo
 *   open    — sem prazo
 * `expected` (0–1): onde devia estar hoje para chegar ao prazo a tempo (null sem prazo) — o traço de "hoje".
 */
export function goalInfo(goal) {
  const value = goalValue(goal);
  const target = goal.target || 0;
  const pct = target > 0 ? Math.max(0, Math.min(100, (value / target) * 100)) : 0;
  const remaining = r2(Math.max(0, target - value));
  const today = todayISO();
  let status = 'open', monthly = null, daysLeft = null, expected = null;
  // Atingida uma vez, fica cumprida: gastar o dinheiro naquilo para que se juntou não a torna "atrasada".
  // O fundo de emergência é a exceção: se baixar do alvo, volta a precisar de ser reposto.
  if (value >= target || (!goal.emergency && goalReachedMoveId(goal))) return { value, target, pct: 100, remaining: 0, status: 'done', monthly, daysLeft, expected };
  if (goal.deadline) {
    daysLeft = daysBetween(today, goal.deadline);
    if (daysLeft < 0) { status = 'late'; expected = 1; } else {
      monthly = Math.ceil(remaining / monthsUntil(goal.deadline));
      const start = (goal.createdAt || today).slice(0, 10);
      const span = Math.max(1, daysBetween(start, goal.deadline));
      expected = Math.min(1, Math.max(0, daysBetween(start, today) / span));
      status = value + 0.5 >= target * expected * 0.9 ? 'ontrack' : 'behind';
    }
  }
  return { value, target, pct, remaining, status, monthly, daysLeft, expected };
}

/** Movimento com que a meta foi atingida pela primeira vez (para a marca no histórico), ou null. */
export function goalReachedMoveId(goal) {
  if (!(goal.target > 0)) return null;
  let run = 0;
  for (const m of [...goalMoves(goal)].reverse()) {
    run = r2(run + MOVE_SIGN[m.kind] * m.amount);
    if (run >= goal.target) return m.id;
  }
  return null;
}

/** Despesa média por mês nos últimos 3 meses completos com despesas (para sugerir o fundo de emergência). */
export function avgMonthlyExpense() {
  const cur = currentMonthKey();
  // O consumo do mês pela regra única (isSpend): sem acertos, sem kilapes e sem o apoio de um kilape perdoado.
  const spentIn = (k) => STATE.transactions.filter((t) => isSpend(t) && t.date.slice(0, 7) === k).reduce((s, t) => s + t.amount, 0);
  const totals = fullMonthsBefore(cur, 3).map(spentIn).filter((v) => v > 0);
  if (totals.length) return Math.round(totals.reduce((s, v) => s + v, 0) / totals.length);
  // Ainda sem um mês inteiro: o mais alto dos dois meses incompletos (nos primeiros dias, o atual quase não tem gastos).
  return Math.round(Math.max(spentIn(shiftMonth(cur, -1)), spentIn(cur)));
}

/** A meta é de curto prazo (até 1 ano) ou é o fundo de emergência: pede segurança e acesso rápido. */
function needsSafety(goal) {
  return !!goal.emergency || (!!goal.deadline && daysBetween(todayISO(), goal.deadline) <= 365);
}

/**
 * Avisos de uma meta sobre as aplicações onde está o dinheiro. Cada aviso: { potId, kind, text }.
 *   maturity  — a aplicação vence depois do prazo da meta
 *   liquidity — fundo de emergência preso numa aplicação que ainda não venceu
 *   risk      — prazo curto numa aplicação que oscila
 *   illiquid  — prazo curto num bem que não se vende depressa
 */
export function goalWarnings(goal) {
  const out = [];
  const status = goalInfo(goal).status;
  if (status === 'done' && !goal.emergency) return out;
  const safe = needsSafety(goal);
  const why = goal.emergency ? 'A reserva precisa de dinheiro seguro e à mão.' : 'Para um prazo de menos de 1 ano, prefere algo seguro e de acesso rápido.';
  potsOfGoal(goal.id).forEach((p) => {
    if (potValue(p.id) <= 0) return;
    const t = investType(p.invest);
    const mDays = maturityDays(p);
    if (goal.deadline && mDays !== null && mDays >= 0 && p.maturity > goal.deadline) {
      out.push({ potId: p.id, kind: 'maturity', text: `${p.name} só vence a ${shortDate(p.maturity)}, depois do prazo da meta (${shortDate(goal.deadline)}). O dinheiro pode não estar disponível a tempo.` });
    } else if (goal.emergency && mDays !== null && mDays > 31) {
      out.push({ potId: p.id, kind: 'liquidity', text: `${p.name} só vence a ${shortDate(p.maturity)}. ${why}` });
    }
    const named = p.name.toLowerCase().includes(t.label.toLowerCase()) ? p.name : `${p.name} (${t.label.toLowerCase()})`;
    if (safe && t.risky) out.push({ potId: p.id, kind: 'risk', text: `${named} pode cair de valor de um mês para o outro. ${why}` });
    if (safe && t.illiquid) out.push({ potId: p.id, kind: 'illiquid', text: `${p.name} é um imóvel: não se transforma em dinheiro depressa. ${why}` });
  });
  return out;
}

/** Avisos que dizem respeito a uma aplicação (pela meta a que serve). */
export function potWarnings(p) {
  const g = goalOfPot(p);
  return g ? goalWarnings(g).filter((w) => w.potId === p.id) : [];
}

/* Poupança de um mês: o dinheiro que saiu de uma conta da app para guardar (menos o que voltou).
   Um valor que já existia antes ("fora das contas", ex.: o valor inicial de um depósito) não é poupança nova;
   rendimentos também não. Sem contas na app, conta tudo o que se guardou. */
const isSaving = (m) => m.kind !== 'value' && (!!m.accountId || !STATE.accounts.length);

/** Guardado (líquido) num mês; `potIds` (Set) limita a algumas aplicações. */
export function savedInMonth(mKey, potIds) {
  return r2(STATE.savingMoves.reduce((s, m) => (m.date.slice(0, 7) === mKey && isSaving(m) && (!potIds || potIds.has(m.potId)) ? s + MOVE_SIGN[m.kind] * m.amount : s), 0));
}

/** Primeiro mês com movimentos (de algumas aplicações), ou null. */
function firstMoveMonth(potIds) {
  let first = null;
  STATE.savingMoves.forEach((m) => { if ((!potIds || potIds.has(m.potId)) && (!first || m.date < first)) first = m.date; });
  return first ? first.slice(0, 7) : null;
}

/**
 * Ritmo: a média guardada nos meses completos antes deste (até 3), sem contar meses antes de `fromKey`
 * (quando se começou). null se ainda não há nenhum mês completo.
 */
export function savingPace(potIds, fromKey) {
  const cur = currentMonthKey();
  const start = fromKey || firstMoveMonth(potIds);
  if (!start) return null;
  const keys = [1, 2, 3].map((i) => shiftMonth(cur, -i)).filter((k) => k >= start);
  if (!keys.length) return null;
  return { months: keys.length, avg: r2(keys.reduce((s, k) => s + savedInMonth(k, potIds), 0) / keys.length) };
}

const monthsBetween = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
/** Valor de uma meta numa data. */
export function goalValueAt(goal, iso) { return r2(potsOfGoal(goal.id).reduce((s, p) => s + potValue(p.id, iso), 0)); }

/** Variação de uma meta num mês (guardado − retirado + rendimento). */
export function goalChangeInMonth(goal, mKey) {
  const ids = new Set(potsOfGoal(goal.id).map((p) => p.id));
  return r2(STATE.savingMoves.reduce((s, m) => (ids.has(m.potId) && m.date.slice(0, 7) === mKey ? s + MOVE_SIGN[m.kind] * m.amount : s), 0));
}

/**
 * Para onde vai uma meta ao ritmo de agora: rate (por mês), em que mês chega (reach) e quantos meses
 * depois do prazo (late, > 0 = atrasa). null se já está feita.
 */
export function goalForecast(goal) {
  const g = goalInfo(goal);
  if (g.status === 'done') return null;
  const ids = new Set(potsOfGoal(goal.id).map((p) => p.id));
  const pace = savingPace(ids, goal.createdAt ? goal.createdAt.slice(0, 7) : null);
  const rate = pace && pace.avg > 0 ? pace.avg : 0;
  const cur = currentMonthKey();
  const reach = rate > 0 ? shiftMonth(cur, Math.max(1, Math.ceil(g.remaining / rate))) : null;
  const late = reach && goal.deadline ? monthsBetween(goal.deadline.slice(0, 7), reach) : null;
  return { rate, months: pace ? pace.months : 0, reach, late };
}

/** O que as metas com prazo pedem por mês: { rows: [{ goal, monthly, remaining }], total }. */
export function goalsNeed() {
  const rows = STATE.goals.map((goal) => ({ goal, g: goalInfo(goal) }))
    .filter((x) => x.g.monthly > 0)
    .map((x) => ({ goal: x.goal, monthly: x.g.monthly, remaining: x.g.remaining }))
    .sort((a, b) => b.monthly - a.monthly);
  return { rows, total: rows.reduce((s, r) => s + r.monthly, 0) };
}

/** Fundo de emergência: quantos meses de despesas cobre. null sem despesas registadas. */
export function emergencyCover(goal) {
  const avg = avgMonthlyExpense();
  if (!(avg > 0)) return null;
  const value = goalValue(goal);
  return { avg, months: Math.floor((value / avg) * 10) / 10, targetMonths: goal.target > 0 ? Math.round((goal.target / avg) * 10) / 10 : 0 };
}

/** Aplicações com valor que vencem nos próximos `days` dias ou já venceram (a mais próxima primeiro). */
export function maturingPots(days = 30) {
  return STATE.savings
    .map((p) => ({ p, days: maturityDays(p), value: potValue(p.id) }))
    .filter((x) => x.days !== null && x.days <= days && x.value > 0)
    .sort((a, b) => a.days - b.days);
}
