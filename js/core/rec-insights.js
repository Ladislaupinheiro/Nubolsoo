/* =========================================================
   core/rec-insights.js — Os cálculos da aba Recorrentes: o equilíbrio entre o que entra e o que sai todos os meses.
     Mês: o que entra e sai (feito, atrasado, por fazer) e se o dinheiro chega até a próxima entrada, conta a conta.
     Um mês normal: quanto entra e quanto sai (semanais × 52/12, anuais ÷ 12, as que variam pela média).
     À frente: os próximos meses, o que muda de valor e o que parece recorrente nos movimentos.
     Uma recorrente: o histórico de cada vez (a tempo ou dias depois) e os valores.
   ========================================================= */

import { ADJUST_CAT } from './constants.js';
import { totalBalanceOn } from './analysis.js';
import { daysInMonth, shiftMonth, todayISO } from './format.js';
import { addDays } from './kilapes.js';
import { balanceOn, ledger, norm } from './ledger.js';
import { isSkipped, monthItems, occurrenceDate } from './recurring.js';
import { STATE } from './state.js';

const r2 = (v) => Math.round(v * 100) / 100;
const sumOf = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));
const dayOf = (iso) => Number(iso.slice(8, 10));
const pad = (n) => String(n).padStart(2, '0');
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export const ruleName = (rule) => rule.description || rule.category;
export const isIncome = (rule) => rule.type === 'income';

/** A regra ainda conta: ativa e sem ter terminado. */
export const isLive = (rule, today = todayISO()) => rule.active !== false && (!rule.endDate || rule.endDate >= today);

/** Movimentos ligados a uma regra, do mais antigo para o mais recente (pela data da ocorrência). */
export function linkedTx(rule) {
  return STATE.transactions.filter((t) => t.recurringId === rule.id).sort((a, b) => a.recurringDate.localeCompare(b.recurringDate));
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

/* ----------------------- O mês ----------------------- */

/**
 * Ocorrências de um mês com o valor real (o do movimento, se já foi marcado) e o estado:
 * late = por marcar e a data já passou (também uma automática, se apagaste o movimento que ela criou).
 */
export function recItems(mKey, today = todayISO()) {
  const txs = new Map(STATE.transactions.filter((t) => t.recurringId).map((t) => [`${t.recurringId}|${t.recurringDate}`, t]));
  return monthItems(mKey).map((i) => {
    const tx = txs.get(`${i.rule.id}|${i.date}`) || null;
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

/** O que entra e sai num mês: totais, o já feito e o atrasado. net = entra − sai. */
export function monthBalance(items) {
  const ins = items.filter((i) => i.income), outs = items.filter((i) => !i.income);
  const done = (l) => sumOf(l.filter((i) => i.paid), (i) => i.amount);
  const late = (l) => sumOf(l.filter((i) => i.late), (i) => i.amount);
  const inTotal = sumOf(ins, (i) => i.amount), outTotal = sumOf(outs, (i) => i.amount);
  return {
    inTotal, inDone: done(ins), inLate: late(ins),
    outTotal, outDone: done(outs), outLate: late(outs),
    net: r2(inTotal - outTotal)
  };
}

/* ----------------------- Um mês normal ----------------------- */

/**
 * Quanto entra e quanto sai num mês normal, regra a regra (do maior para o menor), e o que fica livre.
 * O que só começa mais tarde (um salário novo daqui a 3 meses) ainda não conta; uma anual conta sempre.
 */
export function recurringSplit(today = todayISO()) {
  const until = `${shiftMonth(today.slice(0, 7), 1)}-31`;
  const live = STATE.recurring.filter((r) => isLive(r, today) && (r.frequency === 'yearly' || r.startDate <= until));
  const rows = (type) => live.filter((r) => r.type === type).map((rule) => ({ rule, value: monthlyValue(rule) })).sort((a, b) => b.value - a.value);
  const ins = rows('income'), outs = rows('expense');
  const inTotal = sumOf(ins, (x) => x.value), outTotal = sumOf(outs, (x) => x.value);
  return { ins, outs, inTotal, outTotal, free: r2(inTotal - outTotal), share: inTotal > 0 ? Math.round((outTotal / inTotal) * 100) : null };
}

/* ----------------------- Chega até a próxima entrada? ----------------------- */

/**
 * O resto do mês atual, a partir do que tens hoje: as recorrentes por marcar (as atrasadas, mesmo as do mês passado,
 * contam hoje) e o que já está registado para depois de hoje.
 *   days: [{ day, value }] — total nas contas no fim de cada dia (até hoje, o real; depois, o previsto);
 *   marks: [{ day, value, kind: 'in'|'out', names }] — os dias com recorrentes;
 *   accounts: [{ id, start, min, minDay, short, culprit }] — só as contas com algo por marcar até ao fim do mês;
 *   anchor: a maior entrada por marcar (ex.: o salário) e o que sai/entra antes dela; low: o ponto mais baixo daqui para a frente.
 * null se não há nada por marcar até ao fim do mês.
 */
export function cashPlan(today = todayISO()) {
  const mKey = today.slice(0, 7);
  const dim = daysInMonth(mKey);
  const tDay = dayOf(today);
  const open = openItems(today);
  if (!open.length) return null;
  const fallback = STATE.accounts[0] && STATE.accounts[0].id;
  const events = open.map((i) => ({
    day: i.late ? tDay : dayOf(i.date), cash: i.income ? i.amount : -i.amount,
    accountId: i.rule.accountId || fallback, item: i
  }));
  const all = ledger();
  all.forEach((e) => { if (e.date > today && e.date.slice(0, 7) === mKey && e.cash) events.push({ day: dayOf(e.date), cash: e.cash, accountId: e.rec.accountId }); });

  // Total por dia: até hoje, o real; depois, hoje + o que vem.
  const base = totalBalanceOn(today, all);
  const days = [];
  for (let d = 1; d <= dim; d++) {
    const iso = `${mKey}-${pad(d)}`;
    const value = d <= tDay
      ? base - all.reduce((s, e) => (e.date > iso && e.date <= today ? s + e.cash : s), 0)
      : base + events.reduce((s, e) => (e.day <= d ? s + e.cash : s), 0);
    days.push({ day: d, value: r2(value) });
  }
  // Hoje já inclui as atrasadas (contam como se saíssem hoje).
  days[tDay - 1].value = r2(base + events.reduce((s, e) => (e.day <= tDay ? s + e.cash : s), 0));

  // Marcas: os dias com recorrentes (feitas e por marcar).
  const byDay = new Map();
  [...recItems(mKey, today).filter((i) => i.paid), ...open].forEach((i) => {
    const d = i.late ? tDay : dayOf(i.date);
    const m = byDay.get(d) || { day: d, cash: 0, names: [] };
    m.cash += i.income ? i.amount : -i.amount;
    m.names.push(`${ruleName(i.rule)} ${i.income ? '+' : '−'}${Math.round(i.amount)}`);
    byDay.set(d, m);
  });
  const marks = [...byDay.values()].sort((a, b) => a.day - b.day)
    .map((m) => ({ day: m.day, value: days[m.day - 1].value, kind: m.cash >= 0 ? 'in' : 'out', names: m.names }));

  // Conta a conta: o mínimo até ao fim do mês (no mesmo dia, sai antes de entrar).
  const accounts = [];
  STATE.accounts.forEach((a) => {
    const evs = events.filter((e) => e.accountId === a.id).sort((x, y) => x.day - y.day || x.cash - y.cash);
    if (!evs.some((e) => e.item)) return;
    const start = balanceOn(a.id, today);
    let run = start, min = start, minDay = tDay, culprit = null;
    evs.forEach((e) => {
      run = r2(run + e.cash);
      if (run < min) { min = run; minDay = e.day; }
      if (run < 0 && !culprit && e.item) culprit = e.item;
    });
    accounts.push({ id: a.id, name: a.name, start, min, minDay, short: min < 0 ? r2(-min) : 0, culprit, ins: sumOf(evs.filter((e) => e.cash > 0), (e) => e.cash) });
  });

  const ins = open.filter((i) => i.income);
  const big = ins.length ? ins.reduce((a, b) => (b.amount > a.amount ? b : a)) : null;
  const anchorDay = big ? (big.late ? tDay : dayOf(big.date)) : dim + 1;
  const before = events.filter((e) => e.item && e.day < anchorDay && e.item !== big);
  const anchor = big ? {
    name: ruleName(big.rule), day: anchorDay, amount: big.amount,
    outBefore: sumOf(before.filter((e) => e.cash < 0), (e) => -e.cash), inBefore: sumOf(before.filter((e) => e.cash > 0), (e) => e.cash)
  } : null;
  const future = days.slice(tDay - 1);
  const low = future.reduce((m, x) => (x.value < m.value ? x : m), future[0]);
  return { mKey, dim, tDay, days, marks, accounts, anchor, low, end: days[dim - 1].value, outLeft: sumOf(open.filter((i) => !i.income), (i) => i.amount) };
}

/* ----------------------- Os próximos meses ----------------------- */

/**
 * Os n meses depois do atual: o que entra e sai (as que variam pela média), as anuais e o que sobra.
 * ends: entradas que acabam nesse período (o mês em que deixam de entrar).
 */
export function nextMonths(n = 6, today = todayISO()) {
  const cur = today.slice(0, 7);
  const months = Array.from({ length: n }, (_, k) => shiftMonth(cur, k + 1)).map((key) => {
    const items = monthItems(key);
    const amt = (i) => usualAmount(i.rule);
    const ins = items.filter((i) => isIncome(i.rule)), outs = items.filter((i) => !isIncome(i.rule));
    const yearly = outs.filter((i) => i.rule.frequency === 'yearly');
    const inV = sumOf(ins, amt), outV = sumOf(outs, amt);
    return { key, in: inV, out: outV, yearly: sumOf(yearly, amt), yearlyItems: yearly.map((i) => ({ rule: i.rule, date: i.date, amount: amt(i) })), net: r2(inV - outV) };
  });
  const last = months[months.length - 1].key;
  const ends = STATE.recurring
    .filter((r) => isIncome(r) && isLive(r, today) && r.endDate && r.endDate.slice(0, 7) >= cur && r.endDate.slice(0, 7) < last)
    .map((rule) => ({ rule, from: shiftMonth(rule.endDate.slice(0, 7), 1), value: monthlyValue(rule) }));
  const tight = months.reduce((m, x) => (x.net < m.net ? x : m), months[0]);
  return { months, ends, tight };
}

/* ----------------------- O que mudou de valor? ----------------------- */

/**
 * Pelo que entrou e saiu de facto nos últimos 12 meses:
 *   change: o valor da última vez é diferente do de antes (from → to, desde `since`, perMonth = a diferença num mês normal);
 *   range: as que variam (mínimo e máximo das últimas 6 vezes, avg = a média das 3 últimas), mesmo sem o teres dito:
 *          3 valores diferentes nas últimas 4 vezes.
 * stale: a regra ainda tem o valor antigo (não varia e a última vez foi diferente).
 */
export function valueChanges(today = todayISO()) {
  const from = shiftMonth(today.slice(0, 7), -12);
  const out = [];
  STATE.recurring.filter((r) => isLive(r, today)).forEach((rule) => {
    const txs = linkedTx(rule).filter((t) => t.recurringDate.slice(0, 7) >= from);
    if (txs.length < 2) return;
    if (rule.variable || new Set(txs.slice(-4).map((t) => t.amount)).size >= 3) {
      const vals = txs.slice(-6).map((t) => t.amount), last = vals.slice(-3);
      const min = Math.min(...vals), max = Math.max(...vals);
      if (txs.length >= 3 && max > min) out.push({ rule, kind: 'range', min, max, n: vals.length, avg: r2(last.reduce((s, v) => s + v, 0) / last.length) });
      return;
    }
    const to = txs[txs.length - 1].amount;
    let k = txs.length - 1;
    while (k > 0 && txs[k - 1].amount === to) k--;
    if (k === 0) { if (rule.amount !== to) out.push({ rule, kind: 'stale', to, stale: true }); return; }
    const prev = txs[k - 1].amount;
    const perTime = to - prev;
    const perYear = r2(perTime * (rule.frequency === 'weekly' ? 52 : rule.frequency === 'yearly' ? 1 : 12));
    out.push({
      rule, kind: 'change', from: prev, to, since: txs[k].recurringDate.slice(0, 7),
      pct: prev > 0 ? Math.round((perTime / prev) * 100) : null, perYear, perMonth: r2(perYear / 12), stale: rule.amount !== to
    });
  });
  return out.sort((a, b) => Math.abs(b.perMonth || 0) - Math.abs(a.perMonth || 0));
}

/* ----------------------- Isto parece recorrente ----------------------- */

/** Chave de uma sugestão (para "Não é" não a voltar a mostrar). */
const suggestKey = (t) => `${t.type}|${norm(t.description).trim()}|${t.category}`;

/**
 * Movimentos que se repetem todos os meses e não estão nas recorrentes: a mesma descrição, categoria e tipo
 * em pelo menos 3 meses seguidos (o último é este mês ou o anterior), no máximo 2 vezes por mês,
 * com valores perto uns dos outros (±20 % da mediana). Ficam de fora as já dispensadas ("Não é").
 */
export function suggestions(today = todayISO(), limit = 3) {
  const cur = today.slice(0, 7);
  const first = shiftMonth(cur, -4);
  const dismissed = new Set(STATE.recDismissed || []);
  const known = new Set(STATE.recurring.map((r) => `${r.type}|${norm(r.description).trim()}`));
  const groups = new Map();
  STATE.transactions.forEach((t) => {
    const desc = (t.description || '').trim();
    if (!desc || t.recurringId || t.offBook || t.kind === 'adjust' || t.category === ADJUST_CAT || t.forgiveId || t.date > today || t.date.slice(0, 7) < first) return;
    const key = suggestKey(t);
    const g = groups.get(key) || { key, type: t.type, category: t.category, spell: {}, list: [] };
    g.spell[desc] = (g.spell[desc] || 0) + 1;
    g.list.push(t);
    groups.set(key, g);
  });
  const out = [];
  groups.forEach((g) => {
    if (dismissed.has(g.key) || known.has(`${g.type}|${norm(g.list[0].description).trim()}`)) return;
    const perMonth = {};
    g.list.forEach((t) => { (perMonth[t.date.slice(0, 7)] = perMonth[t.date.slice(0, 7)] || []).push(t); });
    if (Object.values(perMonth).some((l) => l.length > 2)) return;
    // Meses seguidos até este mês ou o anterior.
    let end = perMonth[cur] ? cur : perMonth[shiftMonth(cur, -1)] ? shiftMonth(cur, -1) : null;
    if (!end) return;
    const months = [];
    for (let k = end; perMonth[k]; k = shiftMonth(k, -1)) months.unshift(k);
    if (months.length < 3) return;
    const list = months.flatMap((k) => perMonth[k]);
    const m = median(list.map((t) => t.amount));
    if (list.some((t) => Math.abs(t.amount - m) > m * 0.2)) return;
    const accCount = {};
    list.forEach((t) => { accCount[t.accountId] = (accCount[t.accountId] || 0) + 1; });
    const name = Object.entries(g.spell).sort((a, b) => b[1] - a[1])[0][0];
    const lastDate = list.map((t) => t.date).sort().pop();
    const person = list.find((t) => t.personId);
    out.push({
      key: g.key, type: g.type, name, category: g.category,
      amount: Math.round(m / 100) * 100, day: Math.round(median(list.map((t) => dayOf(t.date)))),
      months, lastDate,
      accountId: Object.entries(accCount).sort((a, b) => b[1] - a[1])[0][0],
      personId: person ? person.personId : null
    });
  });
  return out.sort((a, b) => b.amount - a.amount).slice(0, limit);
}

/** Primeira data de uma sugestão como recorrente: o mês a seguir ao da última vez, no dia de costume. */
export function suggestionStart(s) {
  const key = shiftMonth(s.lastDate.slice(0, 7), 1);
  return `${key}-${pad(Math.min(s.day, daysInMonth(key)))}`;
}

/* ----------------------- Uma recorrente ----------------------- */

/**
 * As últimas n vezes de uma regra até ao fim do mês atual: cada uma com o estado e os dias de diferença
 * (a data em que foi marcada menos a da ocorrência; antes do dia conta como no dia).
 * state: 'ok' (no dia) | 'late' (dias depois) | 'missed' (passou e não foi marcada) | 'open' (ainda não chegou).
 */
export function ruleHistory(rule, today = todayISO(), n = 12) {
  const cur = today.slice(0, 7);
  const until = `${cur}-${pad(daysInMonth(cur))}`;
  const txs = new Map(linkedTx(rule).map((t) => [t.recurringDate, t]));
  const dates = [];
  for (let i = 0; i < 6000; i++) {
    const d = occurrenceDate(rule, i);
    if (d > until || (rule.endDate && d > rule.endDate)) break;
    if (txs.has(d) || !isSkipped(rule, d)) dates.push(d);
  }
  return dates.slice(-n).map((date) => {
    const tx = txs.get(date) || null;
    const delay = tx ? Math.max(0, daysBetween(date, tx.date)) : null;
    const state = tx ? (delay > 0 ? 'late' : 'ok') : date < today ? 'missed' : 'open';
    return { date, tx, delay, amount: tx ? tx.amount : null, state };
  });
}

/** Total marcado de uma regra num ano. */
export function ruleYearTotal(rule, year) {
  return sumOf(linkedTx(rule).filter((t) => t.date.startsWith(String(year))), (t) => t.amount);
}
