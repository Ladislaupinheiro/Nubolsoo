/* =========================================================
   core/savings.js — Futuro: metas (o destino) e aplicações (o veículo).
   Meta (store 'goals'): para quê, quanto e até quando. Não guarda dinheiro: o seu valor é a soma
     das aplicações ligadas a ela. `emergency` marca o fundo de emergência.
   Aplicação (store 'savings'): onde o dinheiro está de facto (dinheiro guardado, depósito a prazo, OT…),
     com taxa e vencimento. Serve no máximo uma meta (`goalId`); uma meta pode juntar várias.
   O valor de cada aplicação vem dos movimentos (store 'savingMoves'):
     in    — guardei   (sai de uma conta, se indicada)
     out   — retirei   (entra numa conta, se indicada)
     value — rendimento/atualização de valor (com sinal; não mexe nas contas)
   Poupança do mês = o que saiu das contas da app para guardar (um valor que já existia não conta).
   Ritmo = a média dos meses completos (até 3); daí a previsão de cada meta e o que as metas pedem por mês.
   Pilares (pela intenção, potPillar): Reserva = o fundo de emergência; Poupança = uma meta, ou sem meta se escolhes
   "guardar"; Investimento = sem meta, para render. Sem escolha, o produto decide (cofre/conta poupança → Poupança).
   ========================================================= */

import { currentMonthKey, localISO, shortDate, shiftMonth, todayISO } from './format.js';
import { STATE } from './state.js';
import { fullMonthsBefore } from './analysis.js';
import { isSpend } from './ledger.js';
import { ownBalance } from './finance-selectors.js';

/**
 * Tipos de aplicação, com o ícone do azulejo.
 *   yields   — rende/oscila: mostra taxa, vencimento e "Atualizar valor"
 *   risky    — o valor pode cair de um mês para o outro
 *   illiquid — não se transforma em dinheiro depressa
 */
export const INVEST_TYPES = [
  { key: 'cash', label: 'Dinheiro guardado', icon: 'piggy', yields: false },
  { key: 'poupanca', label: 'Conta poupança', icon: 'bank', yields: true },
  { key: 'dp', label: 'Depósito a prazo', icon: 'bank', yields: true },
  { key: 'ot', label: 'Obrigações do Tesouro', icon: 'receipt', yields: true },
  { key: 'fundo', label: 'Fundo', icon: 'trend', yields: true },
  { key: 'acoes', label: 'Ações', icon: 'trend', yields: true, risky: true },
  { key: 'cripto', label: 'Cripto', icon: 'coins', yields: true, risky: true },
  { key: 'imovel', label: 'Imóvel', icon: 'home', yields: true, illiquid: true },
  { key: 'outro', label: 'Outro', icon: 'dots', yields: true }
];
export const investType = (key) => INVEST_TYPES.find((t) => t.key === key) || INVEST_TYPES[0];
export const potYields = (p) => investType(p.invest).yields;

const MOVE_SIGN = { in: 1, out: -1, value: 1 };
const round2 = (v) => Math.round(v * 100) / 100;
const dayMs = 864e5;
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / dayMs);

export function potById(id) { return STATE.savings.find((p) => p.id === id) || null; }
export function goalById(id) { return STATE.goals.find((g) => g.id === id) || null; }
/** Aplicações ligadas a uma meta. */
export function potsOfGoal(goalId) { return STATE.savings.filter((p) => p.goalId === goalId); }
/** Meta de uma aplicação (ou null). */
export function goalOfPot(p) { return p && p.goalId ? goalById(p.goalId) : null; }

/* ----------------------- Pilares ----------------------- */
/** Produtos que, sem meta nem escolha, contam como Poupança (os outros, como Investimento). */
const SAVING_PRODUCTS = new Set(['cash', 'poupanca']);
/** O pilar que uma aplicação sem meta teria sem escolha tua (pelo produto). */
export const defaultPillar = (invest) => (SAVING_PRODUCTS.has(invest || 'cash') ? 'saving' : 'invest');

/**
 * A intenção do dinheiro de uma aplicação: 'reserve' (o fundo de emergência), 'saving' (uma meta, ou sem meta e
 * "guardar") ou 'invest' (sem meta, para render). O produto (cofre, DP, fundo…) só diz onde o dinheiro está.
 */
export function potPillar(p) {
  const goal = goalOfPot(p);
  if (goal && goal.emergency) return 'reserve';
  if (goal) return 'saving';
  return p && (p.pillar === 'saving' || p.pillar === 'invest') ? p.pillar : defaultPillar(p && p.invest);
}

/** Aplicações de um pilar. */
export const potsOfPillar = (k) => STATE.savings.filter((p) => potPillar(p) === k);

/** Quanto há hoje em cada pilar e no total. */
export function pillarTotals() {
  const out = { reserve: 0, saving: 0, invest: 0 };
  STATE.savings.forEach((p) => { out[potPillar(p)] += potValue(p.id); });
  Object.keys(out).forEach((k) => { out[k] = round2(out[k]); });
  return { ...out, total: round2(out.reserve + out.saving + out.invest) };
}

/** O Investimento: quanto vale, quanto puseste, quanto rendeu (ao todo, em % e este ano). */
export function investSummary() {
  const pots = potsOfPillar('invest');
  const st = pots.map((p) => potStats(p.id));
  const sum = (f) => round2(st.reduce((s, x) => s + f(x), 0));
  const contributed = sum((x) => x.contributed), gain = sum((x) => x.gain);
  return { pots, value: sum((x) => x.value), contributed, gain, yearGain: sum((x) => x.yearGain), gainPct: contributed > 0 ? (gain / contributed) * 100 : null };
}

/* ----------------------- Aplicações ----------------------- */

const byRecent = (a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || ''));

/** Movimentos de uma aplicação, do mais recente para o mais antigo. */
export function movesFor(potId) { return STATE.savingMoves.filter((m) => m.potId === potId).sort(byRecent); }

/** O que os movimentos de uma aplicação somam (guardado − retirado + rendimento), até uma data se dada. */
export function potMovesValue(potId, untilISO) {
  return round2(STATE.savingMoves.reduce((s, m) => (m.potId === potId && (!untilISO || m.date <= untilISO) ? s + MOVE_SIGN[m.kind] * m.amount : s), 0));
}

/** Uma aplicação numa conta tua (holdIn): vale o saldo dessa conta. */
const heldIn = (potId) => { const p = potById(potId); return p && p.holdIn && STATE.accounts.some((a) => a.id === p.holdIn) ? p.holdIn : null; };

/** Valor da aplicação (até uma data ISO, se dada). Numa conta tua, conta também o que lá registaste. */
export function potValue(potId, untilISO) {
  const acc = heldIn(potId);
  return round2(potMovesValue(potId, untilISO) + (acc ? ownBalance(acc, untilISO) : 0));
}

/** Total guardado e investido em todas as aplicações. */
export function totalSavings(untilISO) { return round2(STATE.savings.reduce((s, p) => s + potValue(p.id, untilISO), 0)); }

/** Efeito no saldo das contas: guardar tira dinheiro da conta, retirar põe. */
export function savingsCash(accountId, untilISO) {
  return STATE.savingMoves.reduce((s, m) => {
    if (!m.accountId || m.kind === 'value' || (accountId && m.accountId !== accountId) || (untilISO && m.date > untilISO)) return s;
    return s + (m.kind === 'in' ? -m.amount : m.amount);
  }, 0);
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
  return { value: round2(contributed + gain), contributed: round2(contributed), gain: round2(gain), yearGain: round2(yearGain), gainPct: contributed > 0 ? gain / contributed * 100 : null };
}

/** Dias até ao vencimento da aplicação (negativo = já venceu), ou null. */
export function maturityDays(pot) {
  return potYields(pot) && pot.maturity ? daysBetween(todayISO(), pot.maturity) : null;
}

/** Rendimento mensal estimado (bruto) a partir da taxa anual. */
export function monthlyYield(pot) {
  return potYields(pot) && pot.rate > 0 ? Math.round(potValue(pot.id) * pot.rate / 100 / 12) : null;
}

/* ----------------------- Metas ----------------------- */

/** Valor de uma meta: soma das aplicações ligadas. */
export function goalValue(goal) { return round2(potsOfGoal(goal.id).reduce((s, p) => s + potValue(p.id), 0)); }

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
  const remaining = round2(Math.max(0, target - value));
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
    run = round2(run + MOVE_SIGN[m.kind] * m.amount);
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

/* ----------------------- Avisos: o prazo da meta escolhe o veículo ----------------------- */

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

/* ----------------------- Quanto guardas por mês? ----------------------- */

/* Poupança de um mês: o dinheiro que saiu de uma conta da app para guardar (menos o que voltou).
   Um valor que já existia antes ("fora das contas", ex.: o valor inicial de um depósito) não é poupança nova;
   rendimentos também não. Sem contas na app, conta tudo o que se guardou. */
const isSaving = (m) => m.kind !== 'value' && (!!m.accountId || !STATE.accounts.length);

/** Guardado (líquido) num mês; `potIds` (Set) limita a algumas aplicações. */
export function savedInMonth(mKey, potIds) {
  return round2(STATE.savingMoves.reduce((s, m) => (m.date.slice(0, 7) === mKey && isSaving(m) && (!potIds || potIds.has(m.potId)) ? s + MOVE_SIGN[m.kind] * m.amount : s), 0));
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
  return { months: keys.length, avg: round2(keys.reduce((s, k) => s + savedInMonth(k, potIds), 0) / keys.length) };
}

const monthsBetween = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

/** Valor de uma meta numa data. */
export function goalValueAt(goal, iso) { return round2(potsOfGoal(goal.id).reduce((s, p) => s + potValue(p.id, iso), 0)); }

/** Variação de uma meta num mês (guardado − retirado + rendimento). */
export function goalChangeInMonth(goal, mKey) {
  const ids = new Set(potsOfGoal(goal.id).map((p) => p.id));
  return round2(STATE.savingMoves.reduce((s, m) => (ids.has(m.potId) && m.date.slice(0, 7) === mKey ? s + MOVE_SIGN[m.kind] * m.amount : s), 0));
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

/* ----------------------- Se precisares amanhã, quanto consegues usar? ----------------------- */

const AVAIL = { cash: 'hand', poupanca: 'hand', dp: 'locked', ot: 'locked', imovel: 'locked', outro: 'locked', fundo: 'swing', acoes: 'swing', cripto: 'swing' };
/** 'hand' (à mão), 'locked' (preso até vencer ou difícil de vender) ou 'swing' (pode oscilar). Um depósito vencido fica à mão. */
export function potAvailability(p) {
  const k = AVAIL[p.invest || 'cash'] || 'hand';
  const days = maturityDays(p);
  return k === 'locked' && days !== null && days < 0 ? 'hand' : k;
}

/** Aplicações com valor que vencem nos próximos `days` dias ou já venceram (a mais próxima primeiro). */
export function maturingPots(days = 30) {
  return STATE.savings
    .map((p) => ({ p, days: maturityDays(p), value: potValue(p.id) }))
    .filter((x) => x.days !== null && x.days <= days && x.value > 0)
    .sort((a, b) => a.days - b.days);
}

/* ----------------------- Datas ----------------------- */

/** Texto de um número de dias no futuro: "hoje", "amanhã", "em 5 dias", "em 3 meses". */
export function inDaysText(days) {
  if (days === 0) return 'hoje';
  if (days === 1) return 'amanhã';
  if (days < 60) return `em ${days} dias`;
  const months = Math.round(days / 30.4);
  return months < 24 ? `em ${months} meses` : `em ${Math.round(months / 12)} anos`;
}

/** Data ISO daqui a n meses (mantendo o dia, se possível). */
export function isoInMonths(n) {
  const d = new Date();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return localISO(new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last)));
}
