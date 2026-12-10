/* =========================================================
   core/savings.js — Poupança: mealheiros com dinheiro real.
   Um mealheiro (store 'savings') pode ter um objetivo (target + deadline → é uma meta),
   uma aplicação (invest + rate + maturity → é um investimento), as duas coisas, ou nenhuma.
   O valor vem dos movimentos (store 'savingMoves'):
     in    — guardei   (sai de uma conta, se indicada)
     out   — retirei   (entra numa conta, se indicada)
     value — rendimento/atualização de valor (com sinal; não mexe nas contas)
   ========================================================= */

import { currentMonthKey, localISO, todayISO } from './format.js';
import { STATE } from './state.js';

/** Tipos de aplicação, com o ícone do azulejo. */
export const INVEST_TYPES = [
  { key: 'dp', label: 'Depósito a prazo', icon: 'bank' },
  { key: 'ot', label: 'Obrigações do Tesouro', icon: 'receipt' },
  { key: 'fundo', label: 'Fundo', icon: 'trend' },
  { key: 'acoes', label: 'Ações', icon: 'trend' },
  { key: 'poupanca', label: 'Conta poupança', icon: 'piggy' },
  { key: 'imovel', label: 'Imóvel', icon: 'home' },
  { key: 'cripto', label: 'Cripto', icon: 'coins' },
  { key: 'outro', label: 'Outro', icon: 'dots' }
];
export const investType = (key) => INVEST_TYPES.find((t) => t.key === key) || null;

const MOVE_SIGN = { in: 1, out: -1, value: 1 };
const round2 = (v) => Math.round(v * 100) / 100;
const dayMs = 864e5;
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / dayMs);

export function potById(id) { return STATE.savings.find((p) => p.id === id) || null; }
export const isGoal = (p) => p.target > 0;
export const isInvest = (p) => !!p.invest;

/** Movimentos de um mealheiro, do mais recente para o mais antigo. */
export function movesFor(potId) {
  return STATE.savingMoves.filter((m) => m.potId === potId)
    .sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));
}

/** Valor do mealheiro (até uma data ISO, se dada). */
export function potValue(potId, untilISO) {
  return round2(STATE.savingMoves.reduce((s, m) => (m.potId === potId && (!untilISO || m.date <= untilISO) ? s + MOVE_SIGN[m.kind] * m.amount : s), 0));
}

/** Total guardado em todos os mealheiros. */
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
  return { value: round2(contributed + gain), contributed: round2(contributed), gain: round2(gain), yearGain: round2(yearGain), gainPct: contributed > 0 ? gain / contributed * 100 : null };
}

/** Resumo de toda a poupança: total, rendimento deste ano e quanto se guardou (líquido) este mês. */
export function savingsSummary() {
  const year = todayISO().slice(0, 4), month = currentMonthKey();
  let yearGain = 0, monthSaved = 0;
  STATE.savingMoves.forEach((m) => {
    if (m.kind === 'value') { if (m.date.startsWith(year)) yearGain += m.amount; } else if (m.date.startsWith(month)) monthSaved += MOVE_SIGN[m.kind] * m.amount;
  });
  return { total: totalSavings(), yearGain: round2(yearGain), monthSaved: round2(monthSaved) };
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
 */
export function goalInfo(pot) {
  const value = potValue(pot.id);
  const target = pot.target || 0;
  const pct = target > 0 ? Math.max(0, Math.min(100, (value / target) * 100)) : 0;
  const remaining = round2(Math.max(0, target - value));
  const today = todayISO();
  let status = 'open', monthly = null, daysLeft = null;
  // Atingida uma vez, fica cumprida: gastar o dinheiro naquilo para que se juntou não a torna "atrasada".
  if (value >= target || goalReachedMoveId(pot)) return { value, target, pct: 100, remaining: 0, status: 'done', monthly, daysLeft };
  if (pot.deadline) {
    daysLeft = daysBetween(today, pot.deadline);
    if (daysLeft < 0) status = 'late';
    else {
      monthly = Math.ceil(remaining / monthsUntil(pot.deadline));
      const start = (pot.createdAt || today).slice(0, 10);
      const span = Math.max(1, daysBetween(start, pot.deadline));
      const expected = target * Math.min(1, Math.max(0, daysBetween(start, today) / span));
      status = value + 0.5 >= expected * 0.9 ? 'ontrack' : 'behind';
    }
  }
  return { value, target, pct, remaining, status, monthly, daysLeft };
}

/** Data em que a meta foi atingida pela primeira vez (para a marca no histórico), ou null. */
export function goalReachedMoveId(pot) {
  if (!isGoal(pot)) return null;
  let run = 0;
  for (const m of [...movesFor(pot.id)].reverse()) {
    run = round2(run + MOVE_SIGN[m.kind] * m.amount);
    if (run >= pot.target) return m.id;
  }
  return null;
}

/** Dias até ao vencimento da aplicação (negativo = já venceu), ou null. */
export function maturityDays(pot) {
  return pot.invest && pot.maturity ? daysBetween(todayISO(), pot.maturity) : null;
}

/** Rendimento mensal estimado (bruto) a partir da taxa anual. */
export function monthlyYield(pot) {
  return pot.rate > 0 ? Math.round(potValue(pot.id) * pot.rate / 100 / 12) : null;
}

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
