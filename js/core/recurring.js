/* =========================================================
   core/recurring.js — Contas fixas e recorrentes (um só conceito).
   Uma regra tem frequência (mensal/semanal/anual) e um modo:
     • eu confirmo (por omissão): aparece em Recorrentes como Por pagar/receber e só vira movimento num toque;
     • automático (autoPost = true, só se o utilizador o escolher): o movimento é criado sozinho quando a data chega.
   Nada é automático sem ser escolhido: uma regra sem autoPost pede confirmação.
   O estado "pago" deriva do movimento (recurringId + recurringDate). Uma vez que não vai acontecer ("Esta vez não",
   ou os dias em pausa) fica em `skipped`: não aparece nem conta em lado nenhum.
   ========================================================= */

import { addDays, daysBetween, daysInMonth, localISO, MONTH_NAMES, pad, shiftMonth, todayISO } from './dates.js';
import { formatKz } from './format.js';
import { uid } from './ids.js';
import { fromState, groupBy } from './memo.js';
import { r2, sumOf } from './num.js';
import { STATE } from './state.js';

export const FREQUENCY_LABELS = { monthly: 'Mensal', weekly: 'Semanal', yearly: 'Anual' };

export const isAuto = (rule) => rule.autoPost === true;

/** Data (YYYY-MM-DD) da ocorrência nº i (0 = a data de início). Calculada a partir do início, para não acumular desvios (ex.: dia 31). */
export function occurrenceDate(rule, i) {
  const [y, m, d] = rule.startDate.split('-').map(Number);
  if (rule.frequency === 'weekly') return localISO(new Date(y, m - 1, d + 7 * i));
  const total = (m - 1) + (rule.frequency === 'yearly' ? 12 * i : i);
  const ny = y + Math.floor(total / 12);
  const nm = total % 12;
  const day = Math.min(d, daysInMonth(`${ny}-${pad(nm + 1)}`));
  return `${ny}-${pad(nm + 1)}-${pad(day)}`;
}

/** Todas as datas em que a regra cai no mês `mKey` (0 a 5 datas; semanal pode ter 5). */
function occurrencesInMonth(rule, mKey) {
  const out = [];
  for (let i = 0; i < 6000; i++) {
    const date = occurrenceDate(rule, i);
    const month = date.slice(0, 7);
    if (month > mKey) break;
    if (rule.endDate && date > rule.endDate) break;
    if (month === mKey) out.push(date);
  }
  return out;
}

export const isPaid = (rule, date) => !!paidTx(rule.id, date);
export const isSkipped = (rule, date) => (rule.skipped || []).includes(date);

/** Itens do mês: uma linha por ocorrência de cada regra ativa (sem as que não vão acontecer), ordenados por data. */
export function monthItems(mKey) {
  const today = todayISO();
  const items = [];
  STATE.recurring.filter((r) => r.active !== false).forEach((rule) => {
    occurrencesInMonth(rule, mKey).forEach((date) => {
      const paid = isPaid(rule, date);
      if (!paid && isSkipped(rule, date)) return;
      items.push({ rule, date, paid, auto: isAuto(rule), overdue: !paid && date < today });
    });
  });
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * O dia e a conta propostos para uma ocorrência marcada agora: a data prevista, se já passou (o salário de dia 1 marcado
 * a 16 entrou a 1, e os saldos de lá para cá contam com ele); senão, hoje.
 */
export const settlePlan = (rule, date) => ({
  date: date < todayISO() ? date : todayISO(),
  accountId: rule.accountId || STATE.accounts[0].id
});

/** O movimento de uma ocorrência. `byRule`: foi a recorrente que o criou, e por isso desfazer pode apagá-lo. */
export const txOf = (rule, occurrence, { date, accountId, amount }) => ({
  id: uid(), type: rule.type, category: rule.category, amount, description: rule.description || '', date, accountId,
  recurringId: rule.id, recurringDate: occurrence, byRule: true,
  ...(rule.personId ? { personId: rule.personId } : {}),
  ...(rule.sub ? { sub: rule.sub } : {})
});

/** Os movimentos de cada recorrente. */
const byRule = fromState(['transactions'], () => groupBy(STATE.transactions.filter((t) => t.recurringId), (t) => t.recurringId));
const txsOf = (ruleId) => byRule().get(ruleId) || [];

/** O movimento de uma ocorrência, se já estiver marcada. */
export const paidTx = (ruleId, date) => txsOf(ruleId).find((t) => t.recurringDate === date) || null;

/** O mesmo movimento, sem recorrente. */
export function unlinked(tx) {
  const rest = { ...tx };
  delete rest.recurringId;
  delete rest.recurringDate;
  delete rest.byRule;
  return rest;
}

/** Frase para avisar o que foi registado sozinho: "Registei Netflix (Kz 7.500)." / "Registei 3 recorrentes automáticas: …". */
export function autoPostedText(created) {
  if (!created.length) return '';
  const name = (t) => t.description || t.category;
  if (created.length === 1) return `Registei ${name(created[0])} (${formatKz(created[0].amount)}), automática.`;
  const names = [...new Set(created.map(name))];
  return `Registei ${created.length} recorrentes automáticas: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}.`;
}

/* ----------------------- Esta vez não, pausar e retomar ----------------------- */

/** A regra em pausa, a partir de hoje. */
export const paused = (rule, today = todayISO()) => ({ ...rule, active: false, pausedAt: today });

/** A regra retomada: os dias em pausa não ficam em atraso, e uma automática só volta a registar a partir de hoje. */
export function resumed(rule, today = todayISO()) {
  const { pausedAt, ...rest } = rule;
  const next = { ...rest, active: true, nextIndex: firstIndexFrom(rule, today) };
  if (!pausedAt) return next;
  const off = [];
  for (let i = firstIndexFrom(rule, pausedAt); i < next.nextIndex; i++) off.push(occurrenceDate(rule, i));
  return { ...next, skipped: [...new Set([...(rule.skipped || []), ...off])] };
}

/* ----------------------- Mudar o dia ou o ritmo ----------------------- */

/** A vez da regra nova que corresponde a uma data da antiga: o mesmo mês (ou ano), a mesma semana; ou null. */
function sameTurn(rule, date, sameFreq) {
  const after = firstIndexFrom(rule, date);
  const gap = (d) => Math.abs(daysBetween(date, d));
  const fits = (d) => (rule.frequency === 'monthly' ? d.slice(0, 7) === date.slice(0, 7)
    : rule.frequency === 'yearly' && sameFreq ? d.slice(0, 4) === date.slice(0, 4)
      : gap(d) <= (rule.frequency === 'weekly' ? 3 : 10));
  return [after - 1, after].filter((i) => i >= 0).map((i) => occurrenceDate(rule, i)).filter(fits).sort((a, b) => gap(a) - gap(b))[0] || null;
}

/**
 * Depois de mudar o dia ou o ritmo: o que já estava pago continua pago, na data nova do mesmo período.
 * Devolve { ops, skipped }: as gravações dos movimentos e as vezes que não contam, já nas datas novas.
 */
export function movedDates(old, rule) {
  const same = old.frequency === rule.frequency;
  const taken = new Set(), ops = [];
  [...txsOf(old.id)].sort((a, b) => b.recurringDate.localeCompare(a.recurringDate)).forEach((t) => {
    const to = sameTurn(rule, t.recurringDate, same);
    const date = to && !taken.has(to) ? to : t.recurringDate;
    taken.add(date);
    if (date !== t.recurringDate) ops.push(['put', 'transactions', { ...t, recurringDate: date }]);
  });
  const skipped = [...new Set((old.skipped || []).map((d) => sameTurn(rule, d, same)).filter((d) => d && !taken.has(d)))];
  return { ops, skipped };
}

/** Próxima data da regra depois de `after` (null se a regra já acabou). */
export function nextOccurrence(rule, after = todayISO()) {
  const d = occurrenceDate(rule, firstIndexAfter(rule, after));
  return rule.endDate && d > rule.endDate ? null : d;
}

const WEEKDAYS_AT = ['aos domingos', 'às segundas', 'às terças', 'às quartas', 'às quintas', 'às sextas', 'aos sábados'];
/** O ritmo da regra numa frase: "todos os meses, dia 12" / "todas as semanas, às sextas" / "todos os anos, a 5 de março". */
export function ruleRhythm(rule) {
  const [y, m, d] = rule.startDate.split('-').map(Number);
  if (rule.frequency === 'weekly') return `todas as semanas, ${WEEKDAYS_AT[new Date(y, m - 1, d).getDay()]}`;
  if (rule.frequency === 'yearly') return `todos os anos, a ${d} de ${MONTH_NAMES[m - 1].toLowerCase()}`;
  return `todos os meses, dia ${d}`;
}

/** Índice da primeira ocorrência depois de `date`. */
function firstIndexAfter(rule, date) {
  let i = 0;
  while (i < 5000 && occurrenceDate(rule, i) <= date) i++;
  return i;
}

/** Índice da primeira ocorrência a partir de `date` (contando com esse dia). */
export function firstIndexFrom(rule, date) {
  let i = 0;
  while (i < 5000 && occurrenceDate(rule, i) < date) i++;
  return i;
}

export const ruleName = (rule) => rule.description || rule.category;
export const isIncome = (rule) => rule.type === 'income';
/** A regra ainda conta: ativa e sem ter terminado. */
export const isLive = (rule, today = todayISO()) => rule.active !== false && (!rule.endDate || rule.endDate >= today);

/** Movimentos ligados a uma regra, do mais antigo para o mais recente (pela data da ocorrência). */
export function linkedTx(rule) {
  return [...txsOf(rule.id)].sort((a, b) => a.recurringDate.localeCompare(b.recurringDate));
}

/** Valor de cada vez: o da regra; se o valor varia, a média das 3 últimas vezes marcadas. */
export function usualAmount(rule) {
  if (!rule.variable) return rule.amount;
  const last = linkedTx(rule).slice(-3);
  return last.length ? r2(last.reduce((s, t) => s + t.amount, 0) / last.length) : rule.amount;
}

/** Quanto pesa num mês normal: semanais × 52/12, anuais ÷ 12. */
export function monthlyValue(rule) {
  const v = usualAmount(rule);
  return r2(rule.frequency === 'weekly' ? (v * 52) / 12 : rule.frequency === 'yearly' ? v / 12 : v);
}

/**
 * Ocorrências de um mês com o valor real (o do movimento, se já foi marcado) e o estado:
 * late = por marcar e a data já passou (também uma automática, se apagaste o movimento que ela criou).
 */
export function recItems(mKey, today = todayISO()) {
  return monthItems(mKey).map((i) => {
    const tx = txsOf(i.rule.id).filter((t) => t.recurringDate === i.date).pop() || null;
    return {
      ...i, tx,
      amount: tx ? tx.amount : usualAmount(i.rule),
      income: isIncome(i.rule),
      late: !i.paid && i.date < today,
      isToday: i.date === today
    };
  });
}

/**
 * Tudo o que está por marcar agora: o que ficou em atraso do mês passado, o deste mês e, com `ahead`, o que cai
 * nos próximos dias mesmo que já seja no mês seguinte. O que é de antes de criares a recorrente não conta.
 */
export function openItems(today = todayISO(), ahead = 0) {
  const cur = today.slice(0, 7);
  const before = recItems(shiftMonth(cur, -1), today).filter((i) => i.date.slice(0, 7) >= (i.rule.createdAt || '').slice(0, 7));
  const after = ahead ? recItems(shiftMonth(cur, 1), today).filter((i) => i.date <= addDays(today, ahead)) : [];
  return [...before, ...recItems(cur, today), ...after].filter((i) => !i.paid);
}

/** O que falta pagar este mês nas recorrentes (contas fixas): { count, total }. */
export function billsDue(mKey) {
  const items = recItems(mKey).filter((i) => !i.paid && !i.income);
  return { count: items.length, total: sumOf(items, (i) => i.amount) };
}
