/* =========================================================
   core/analysis.js — Os cálculos das Análises (e o "até hoje" que o Início e Movimentos também usam).
   Tudo conta só até hoje: o que já está registado para depois (um pagamento agendado) ainda não aconteceu.
     Mês: para onde foi o que entrou, como acaba o mês (o Início usa), o que está diferente do normal.
     Categoria: o mês a mês de uma categoria e em quê.
     Ano: resumo, sobra por mês, custo de vida e quanto tens no total.
   O "normal" é a média dos 3 meses anteriores (só os que registaste inteiros), até ao mesmo dia do mês.
   ========================================================= */

import { netWorthAtMonthEnd, totalBalance } from './finance-selectors.js';
import { daysInMonth, shiftMonth, todayISO } from './format.js';
import { daysBetween, kilapeTotals } from './kilapes.js';
import { ledger, norm, totals } from './ledger.js';
import { openItems } from './rec-insights.js';
import { totalSavings } from './savings.js';

const r2 = (v) => Math.round(v * 100) / 100;
const sumOf = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));
const dayOf = (iso) => Number(iso.slice(8, 10));

/** Junta mais uma forma de escrever o nome; fica a mais usada ("Pão" ganha a um "pão " escrito uma vez). */
function addName(g, name) {
  g.spell[name] = (g.spell[name] || 0) + 1;
  if (g.spell[name] > g.spell[g.name]) g.name = name;
}

/* ----------------------- Até hoje ----------------------- */

/** Entradas de um mês até hoje (um mês passado inteiro; um mês futuro, nada). */
export function monthEntries(mKey, today = todayISO(), all = ledger()) {
  const cur = today.slice(0, 7);
  if (mKey > cur) return [];
  return all.filter((e) => e.date.slice(0, 7) === mKey && (mKey < cur || e.date <= today));
}

/** O que entrou e o que saiu num mês, até hoje (a linha financeira, com pessoas). left = entrou − saiu. */
export function monthTotals(mKey, today = todayISO(), all = ledger()) {
  const t = totals(monthEntries(mKey, today, all));
  return { in: t.in, out: t.out, left: r2(t.in - t.out) };
}

/** Dinheiro nas contas no fim do dia `iso`, sem o que está registado para depois. */
export function totalBalanceOn(iso = todayISO(), all = ledger()) {
  return r2(totalBalance() - all.reduce((s, e) => (e.date > iso ? s + e.cash : s), 0));
}

/** Contas + Futuro, hoje. */
function netWorthToday(today = todayISO(), all = ledger()) {
  return r2(totalBalanceOn(today, all) + totalSavings(today));
}

/** Data do primeiro registo (receitas, despesas, poupanças ou kilapes), sem o apoio de antes da app; ou null. */
function firstDate(all) {
  for (let i = all.length - 1; i >= 0; i--) if (!(all[i].src === 'tx' && all[i].rec.offBook)) return all[i].date;
  return null;
}

/** Mês do primeiro registo, ou null. */
export function firstMonth(all = ledger()) {
  const d = firstDate(all);
  return d ? d.slice(0, 7) : null;
}

/**
 * Os últimos `n` meses antes de `mKey` registados por inteiro, o mais antigo primeiro. O mês em que começaste só conta
 * se começaste nos primeiros 3 dias: meio mês faria o "normal" parecer mais baixo do que é.
 */
export function fullMonthsBefore(mKey, n, all = ledger()) {
  const d = firstDate(all);
  if (!d) return [];
  const from = dayOf(d) <= 3 ? d.slice(0, 7) : shiftMonth(d.slice(0, 7), 1);
  const out = [];
  for (let k = shiftMonth(mKey, -1); out.length < n && k >= from; k = shiftMonth(k, -1)) out.unshift(k);
  return out;
}

/** Gasto do dia a dia de um mês, até hoje: o consumo sem as contas fixas (conta com o apoio a pessoas). */
const dailySpent = (mKey, today, all) => sumOf(monthEntries(mKey, today, all).filter((e) => e.spend && !e.rec.recurringId), (e) => e.spend);

/**
 * Quanto gastas por dia no dia a dia, este mês: `spent` a dividir pelos dias que já registaste. Com menos de 5 dias, um
 * só gasto mandava em tudo: usa-se a média dos 3 meses inteiros anteriores; sem eles, null (ainda é cedo).
 */
export function dailyRate(spent, today = todayISO(), all = ledger()) {
  const start = `${today.slice(0, 7)}-01`, first = firstDate(all);
  const days = daysBetween(first && first > start ? first : start, today) + 1;
  if (days >= 5) return spent / days;
  const before = fullMonthsBefore(today.slice(0, 7), 3, all);
  if (!before.length) return null;
  return sumOf(before, (k) => dailySpent(k, today, all)) / before.reduce((s, k) => s + daysInMonth(k), 0);
}

/* ----------------------- A linha do mês ----------------------- */

/**
 * A conta do mês, a mesma em todo o app (até hoje): o que entrou e saiu por grupo (classify, em ledger.js),
 * o que sobrou, o que foi para a reserva, a poupança e o investimento (já descontado o que tiraste)
 * e o que ficou nas contas.
 *   in:  { total, fixed, other, people }
 *   out: { total, fixed, daily, support, people, spend (= fixed + daily + support: o consumo) }
 *   left = in.total − out.total · saved: { reserve, saving, invest, total } · kept = left − saved.total
 */
export function monthLine(mKey, today = todayISO(), all = ledger()) {
  const es = monthEntries(mKey, today, all);
  const inG = { fixed: 0, other: 0, people: 0 };
  const outG = { fixed: 0, daily: 0, support: 0, people: 0 };
  const saved = { reserve: 0, saving: 0, invest: 0 };
  const names = { inFixed: new Set(), fixed: new Set(), daily: {}, support: new Set(), outPeople: new Set(), inPeople: new Set(), pots: { reserve: new Set(), saving: new Set(), invest: new Set() } };
  es.forEach((e) => {
    const r = e.rec;
    if (e.pillar === 'in') {
      inG[e.group] += e.value;
      if (e.group === 'fixed') names.inFixed.add(r.description || r.category);
      if (e.group === 'people') names.inPeople.add(r.personId);
    } else if (e.pillar === 'out') {
      outG[e.group] += e.value;
      if (e.group === 'fixed') names.fixed.add(r.description || r.category);
      else if (e.group === 'daily') names.daily[r.category] = (names.daily[r.category] || 0) + e.value;
      else if (e.group === 'support') { if (r.personId) names.support.add(r.personId); }
      else names.outPeople.add(r.personId);
    } else if (e.pillar) {
      saved[e.pillar] += e.value;
      names.pots[e.pillar].add(r.potId);
    }
  });
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r2(v)]));
  const inR = round(inG), outR = round(outG), savedR = round(saved);
  const inTotal = r2(inR.fixed + inR.other + inR.people);
  const spend = r2(outR.fixed + outR.daily + outR.support);
  const outTotal = r2(spend + outR.people);
  const savedTotal = r2(savedR.reserve + savedR.saving + savedR.invest);
  const left = r2(inTotal - outTotal);
  return {
    in: { ...inR, total: inTotal }, out: { ...outR, spend, total: outTotal }, left,
    saved: { ...savedR, total: savedTotal }, kept: r2(left - savedTotal), count: es.length,
    names: {
      inFixed: [...names.inFixed], fixed: [...names.fixed], support: [...names.support],
      dailyCats: Object.entries(names.daily).sort((a, b) => b[1] - a[1]).map(([c]) => c),
      outPeople: [...names.outPeople], inPeople: [...names.inPeople],
      pots: { reserve: [...names.pots.reserve], saving: [...names.pots.saving], invest: [...names.pots.invest] }
    }
  };
}

/* ----------------------- Como vais acabar o mês? ----------------------- */

/**
 * Previsão para o fim do mês atual, a partir do saldo de hoje: o que já está registado para depois de hoje,
 * as recorrentes por receber e por pagar (com as que ficaram do mês passado), e o dia a dia ao ritmo de até agora
 * (arredondado a 1.000 Kz). early: ainda não há dias que cheguem para saber o ritmo, e o dia a dia fica de fora.
 */
export function monthForecast(today = todayISO(), all = ledger()) {
  const mKey = today.slice(0, 7);
  const day = dayOf(today);
  const remaining = Math.max(0, daysInMonth(mKey) - day);
  const balance = totalBalanceOn(today, all);
  const later = sumOf(all.filter((e) => e.date > today && e.date.slice(0, 7) === mKey), (e) => e.cash);
  const items = openItems(today);
  const pendingOut = sumOf(items.filter((i) => !i.income), (i) => i.amount);
  const pendingIn = sumOf(items.filter((i) => i.income), (i) => i.amount);
  const rate = dailyRate(dailySpent(mKey, today, all), today, all);
  const projVar = Math.round(((rate || 0) * remaining) / 1000) * 1000;
  return { balance, later, pendingIn, pendingOut, projVar, remaining, early: rate === null, forecast: r2(balance + later + pendingIn - pendingOut - projVar) };
}

/* ----------------------- O que está diferente do normal? ----------------------- */

/** Gasto por categoria num mês até ao dia `day` (e nunca depois de hoje). Os acertos ficam de fora. */
function spendByCat(all, mKey, day, today) {
  const out = {};
  all.forEach((e) => {
    if (e.src !== 'tx' || !e.spend || e.rec.kind === 'adjust' || e.date > today || e.date.slice(0, 7) !== mKey || dayOf(e.date) > day) return;
    out[e.rec.category] = (out[e.rec.category] || 0) + e.spend;
  });
  return out;
}

/**
 * Cada categoria do mês face ao normal: a média dos 3 meses anteriores com registos, até ao mesmo dia
 * (num mês passado, o mês inteiro). Devolve null se ainda não há meses anteriores para comparar.
 * rows: [{ cat, now, normal, diff }], da maior diferença para a menor.
 */
export function compareToNormal(mKey, today = todayISO(), all = ledger()) {
  const partial = mKey === today.slice(0, 7);
  const day = partial ? dayOf(today) : 31;
  const months = fullMonthsBefore(mKey, 3, all);
  if (!months.length) return null;
  const now = spendByCat(all, mKey, day, today);
  const normal = {};
  months.forEach((k) => Object.entries(spendByCat(all, k, day, today)).forEach(([c, v]) => { normal[c] = (normal[c] || 0) + v / months.length; }));
  const rows = [...new Set([...Object.keys(now), ...Object.keys(normal)])]
    .map((cat) => ({ cat, now: r2(now[cat] || 0), normal: r2(normal[cat] || 0) }))
    .map((r) => ({ ...r, diff: r2(r.now - r.normal) }))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const nowTotal = sumOf(rows, (r) => r.now), normalTotal = sumOf(rows, (r) => r.normal);
  return { partial, day: partial ? day : daysInMonth(mKey), months, rows, nowTotal, normalTotal, diff: r2(nowTotal - normalTotal) };
}

/* ----------------------- Uma categoria ----------------------- */

/** Gasto de uma categoria nos `n` meses que acabam em `endKey` (o mês atual só até hoje), o mais antigo primeiro. */
export function categoryMonths(cat, endKey, n, today = todayISO(), all = ledger()) {
  return Array.from({ length: n }, (_, i) => shiftMonth(endKey, i - n + 1)).map((key) => ({
    key, value: sumOf(monthEntries(key, today, all).filter((e) => e.spend && e.rec.category === cat), (e) => e.spend)
  }));
}

/** Em quê: os gastos de uma categoria num mês, juntos pela descrição. [{ name, value, count }], do maior para o menor. */
export function categoryWhat(cat, mKey, today = todayISO(), all = ledger()) {
  const groups = new Map();
  monthEntries(mKey, today, all).forEach((e) => {
    if (!e.spend || e.rec.category !== cat) return;
    const name = (e.rec.description || '').trim() || 'Sem descrição';
    const key = norm(name);
    const g = groups.get(key) || { name, spell: {}, value: 0, count: 0 };
    addName(g, name);
    g.value = r2(g.value + e.spend);
    g.count++;
    groups.set(key, g);
  });
  return [...groups.values()].map(({ name, value, count }) => ({ name, value, count })).sort((a, b) => b.value - a.value);
}

/**
 * O gasto do mês numa categoria, por subcategoria (as que tiveram gasto), do maior para o menor.
 * O que não tem subcategoria vem por último, com sub = '' ("Sem subcategoria").
 */
export function categorySubs(cat, mKey, today = todayISO(), all = ledger()) {
  const map = new Map();
  monthEntries(mKey, today, all).forEach((e) => {
    if (!e.spend || e.rec.category !== cat) return;
    const sub = e.rec.sub || '';
    const g = map.get(sub) || { sub, value: 0, count: 0 };
    g.value = r2(g.value + e.spend);
    g.count++;
    map.set(sub, g);
  });
  const rows = [...map.values()];
  return [...rows.filter((r) => r.sub).sort((a, b) => b.value - a.value), ...rows.filter((r) => !r.sub)];
}

/* ----------------------- O ano ----------------------- */

/** Meses de um ano até hoje: ['2026-01', …]. Um ano futuro não tem meses. */
function yearMonths(year, today = todayISO()) {
  const cur = today.slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((k) => k <= cur);
}

/** Cada mês do ano pela linha do mês: entrou, saiu, o consumo por grupo, o que guardaste e o que sobrou. */
export function yearByMonth(year, today = todayISO(), all = ledger()) {
  return yearMonths(year, today).map((key) => {
    const f = monthLine(key, today, all);
    return { key, in: f.in.total, out: f.out.total, spend: f.out.spend, fixed: f.out.fixed, daily: f.out.daily, support: f.out.support, people: f.out.people, saved: f.saved.total, left: f.left, count: f.count };
  });
}

/** Contas + Futuro no fim de cada mês do ano (o mês atual: hoje), e no fim do ano anterior (`start`). */
export function yearNetWorth(year, today = todayISO(), all = ledger()) {
  const cur = today.slice(0, 7);
  const points = yearMonths(year, today).map((key) => ({ key, value: key === cur ? netWorthToday(today, all) : r2(netWorthAtMonthEnd(key)) }));
  return { start: r2(netWorthAtMonthEnd(`${Number(year) - 1}-12`)), points };
}


/**
 * Quanto custa o teu mês: a média do gasto nos últimos 3 meses completos. Com 6 meses completos, compara
 * os 3 últimos com os 3 anteriores (trend em %, e o grupo que mais mudou). null sem nenhum mês completo.
 */
export function costOfLiving(today = todayISO(), all = ledger()) {
  const done = fullMonthsBefore(today.slice(0, 7), 6, all);
  if (!done.length) return null;
  // O custo de vida é o consumo (contas fixas, dia a dia e apoio): o que emprestas volta.
  const flows = done.map((k) => { const f = monthLine(k, today, all); return { key: k, spend: f.out.spend, fixed: f.out.fixed, daily: f.out.daily, support: f.out.support }; });
  const avg = (list, f) => list.reduce((s, x) => s + f(x), 0) / list.length;
  const last = flows.slice(-3);
  const out = { avg: Math.round(avg(last, (x) => x.spend) / 1000) * 1000, months: last.map((x) => x.key), trend: null };
  if (flows.length >= 6) {
    const before = flows.slice(-6, -3);
    const a = avg(before, (x) => x.spend), b = avg(last, (x) => x.spend);
    if (a > 0) {
      const by = ['fixed', 'daily', 'support'].map((k) => ({ k, d: avg(last, (x) => x[k]) - avg(before, (x) => x[k]) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
      out.trend = { pct: Math.round(((b - a) / a) * 100), group: by[0].k, from: before.map((x) => x.key), to: out.months };
    }
  }
  return out;
}


/** Onde gastaste num ano: total por categoria e média por mês (pelos meses do ano com registos). */
export function yearCategories(year, today = todayISO(), all = ledger()) {
  const first = firstMonth(all);
  const months = yearMonths(year, today).filter((k) => first && k >= first);
  const by = {};
  months.forEach((k) => monthEntries(k, today, all).forEach((e) => { if (e.spend) by[e.rec.category] = (by[e.rec.category] || 0) + e.spend; }));
  return Object.entries(by).map(([cat, v]) => ({ cat, value: r2(v), perMonth: months.length ? r2(v / months.length) : 0 })).sort((a, b) => b.value - a.value);
}

/** O que as pessoas te devem menos o que deves (kilapes). */
export function peopleNet() {
  const t = kilapeTotals();
  return { toMe: t.toMe, byMe: t.byMe, net: r2(t.toMe - t.byMe) };
}
