/* =========================================================
   core/ledger.js — O extrato: todo o dinheiro que se mexe nas contas, numa só lista.
   Junta quatro origens com a mesma forma (uma "entrada"):
     tx       — receitas e despesas (store 'transactions'), incluindo acertos e apoio a pessoas
     transfer — dinheiro entre as tuas contas (store 'transfers')
     move     — guardar/retirar numa aplicação do Futuro (store 'savingMoves', só os que passam por uma conta)
     kilape   — emprestar, pedir, receber e pagar a pessoas (store 'kilapes', só os que passam por uma conta)
   Cada entrada diz quanto mexe no saldo (`cash`, com sinal) e, pela regra única dos 5 pilares (classify),
   onde conta na linha financeira:
     pillar 'in'  (entrada) — group fixed (de uma recorrente) | other | people (pedir emprestado, receber de volta)
     pillar 'out' (saída)   — group fixed (de uma recorrente) | daily | support (apoio a pessoas) | people (emprestar, devolver)
     pillar 'reserve' | 'saving' | 'invest' — guardar (+) ou tirar (−), pela intenção da aplicação (potPillar)
     pillar null — fora da linha: entre contas, acertos, o apoio de um kilape perdoado (o dinheiro já saiu ao emprestar)
                   e o apoio de antes de usares o app (não saiu das tuas contas)
   `value`: o valor na linha (positivo nas entradas/saídas; com sinal nos pilares de guardar).
   `spend`/`income`: o gasto e a receita do consumo (sem pessoas), para categorias, orçamento e pesquisa.
   ========================================================= */

import { KIND_SIGN, addDays } from './kilapes.js';
import { daysInMonth, shiftMonth, todayISO } from './format.js';
import { accountBalance, accountById, holdingPot, isHolding } from './finance-selectors.js';
import { recItems } from './rec-insights.js';
import { potById, potPillar } from './savings.js';
import { SUPPORT_CAT } from './constants.js';
import { personById } from './people.js';
import { STATE } from './state.js';

const r2 = (v) => Math.round(v * 100) / 100;
/**
 * Quando um registo foi criado (ISO), para ordenar os do mesmo dia: pela data de criação ou, nos movimentos, pela hora
 * que o próprio id leva no início (DB.uid).
 */
export function bornAt(rec) {
  if (rec.createdAt && rec.createdAt.length > 10) return rec.createdAt;
  const ms = String(rec.id).length >= 12 ? parseInt(String(rec.id).slice(0, 8), 36) : 0;
  return ms > 1.6e12 && ms < 2.8e12 ? new Date(ms).toISOString() : rec.createdAt || String(rec.id);
}
const sum = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));
/** Minúsculas e sem acentos, para a pesquisa não depender de "ç", "ã", etc. */
export const norm = (v) => String(v == null ? '' : v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Um gasto que conta (despesa, sem acertos, sem o apoio de um kilape perdoado nem o de antes do app). */
export const isSpend = (t) => t.type === 'expense' && t.kind !== 'adjust' && !t.forgiveId && !t.offBook;
/** Uma receita que conta (sem acertos). */
const isEarning = (t) => t.type === 'income' && t.kind !== 'adjust';

/** Pilar e grupo de uma receita/despesa (ver o cabeçalho). */
function txLine(t) {
  if (t.type === 'income') return isEarning(t) ? { pillar: 'in', group: t.recurringId ? 'fixed' : 'other' } : { pillar: null, group: '' };
  if (!isSpend(t)) return { pillar: null, group: '' };
  return { pillar: 'out', group: t.category === SUPPORT_CAT ? 'support' : t.recurringId ? 'fixed' : 'daily' };
}

/**
 * Uma receita ou despesa como entrada do extrato. O apoio de antes da app e o kilape perdoado não mexem no saldo.
 * Um acerto mexe no saldo mas não é gasto nem receita.
 */
export function txEntry(t) {
  const sign = t.type === 'income' ? 1 : -1;
  const line = txLine(t);
  return {
    src: 'tx', id: t.id, date: t.date, order: bornAt(t), rec: t, amount: t.amount,
    kind: t.kind === 'adjust' ? 'adjust' : t.type,
    cash: t.offBook || t.forgiveId ? 0 : sign * t.amount,
    ...line, value: line.pillar ? t.amount : 0,
    spend: line.pillar === 'out' ? t.amount : 0,
    income: line.pillar === 'in' ? t.amount : 0
  };
}

const plain = (src, rec, kind, cash, line = { pillar: null, group: '' }, value = 0) => ({
  src, id: rec.id, date: rec.date, order: bornAt(rec), rec, amount: rec.amount, kind, cash, ...line, value, spend: 0, income: 0
});
/** Kilapes: emprestar e devolver saem; pedir emprestado e receber de volta entram (grupo Pessoas). */
const KILAPE_PILLAR = { lend: 'out', pay: 'out', borrow: 'in', receive: 'in' };

/**
 * Todas as entradas, da mais recente para a mais antiga. Com `accountId`, só as que mexem nessa conta
 * (e `cash` é o efeito nela); sem conta, transferências valem 0 (o dinheiro não sai de ti).
 * O resultado fica guardado até os dados mudarem (cada ecrã pede-o dezenas de vezes): é só para ler.
 */
export function ledger(accountId = null) {
  const from = ['transactions', 'transfers', 'savingMoves', 'kilapes', 'savings', 'goals'].map((k) => STATE[k]);
  const size = from.map((l) => l.length).join();
  if (size !== memo.size || from.some((l, i) => l !== memo.from[i])) memo = { from, size, by: new Map() };
  if (!memo.by.has(accountId)) memo.by.set(accountId, Object.freeze(buildLedger(accountId)));
  return memo.by.get(accountId);
}
let memo = { from: [], size: '', by: new Map() };

function buildLedger(accountId) {
  const out = [];
  const inScope = (acc) => !accountId || acc === accountId;
  // Sem conta (o dinheiro disponível), o que se passa numa conta que guarda uma aplicação não mexe no saldo: conta no Futuro.
  const avail = (acc, cash) => (!accountId && isHolding(acc) ? 0 : cash);
  STATE.transactions.forEach((t) => {
    if (accountId && t.accountId !== accountId) return;
    const e = txEntry(t);
    if (!accountId && e.cash && isHolding(t.accountId)) e.cash = 0;
    out.push(e);
  });
  STATE.transfers.forEach((tr) => {
    if (accountId && tr.fromId !== accountId && tr.toId !== accountId) return;
    if (accountId) { out.push(plain('transfer', tr, 'transfer', tr.toId === accountId ? tr.amount : -tr.amount)); return; }
    // Passar para a conta de uma aplicação é guardar; de lá para outra conta, retirar.
    const into = isHolding(tr.toId) && !isHolding(tr.fromId) ? holdingPot(tr.toId) : null;
    const from = isHolding(tr.fromId) && !isHolding(tr.toId) ? holdingPot(tr.fromId) : null;
    const pot = into || from;
    const e = pot ? plain('transfer', tr, 'transfer', into ? -tr.amount : tr.amount, { pillar: potPillar(pot), group: '' }, into ? tr.amount : -tr.amount) : plain('transfer', tr, 'transfer', 0);
    if (pot) e.potId = pot.id;
    out.push(e);
  });
  const held = accountId ? holdingPot(accountId) : null;
  STATE.savingMoves.forEach((m) => {
    if (held && m.potId === held.id && m.accountId !== accountId) {
      // Na conta onde a aplicação vive: o que lá guardaste, retiraste e rendeu mexe no saldo dela.
      const cash = MOVE_CASH[m.kind] * m.amount;
      out.push(plain('move', m, cash >= 0 ? 'save' : 'withdraw', cash, m.kind === 'value' ? undefined : { pillar: potPillar(held), group: '' }, m.kind === 'value' ? 0 : cash));
      return;
    }
    if (!m.accountId || m.kind === 'value' || !inScope(m.accountId)) return;
    out.push(plain('move', m, m.kind === 'in' ? 'save' : 'withdraw', avail(m.accountId, m.kind === 'in' ? -m.amount : m.amount),
      { pillar: potPillar(potById(m.potId)), group: '' }, m.kind === 'in' ? m.amount : -m.amount));
  });
  // O perdão fica de fora: o apoio ligado (txEntry com forgiveId) já o mostra, sem mexer no saldo.
  STATE.kilapes.forEach((k) => {
    if (!k.accountId || k.kind === 'forgive' || !inScope(k.accountId)) return;
    out.push(plain('kilape', k, k.kind, avail(k.accountId, -KIND_SIGN[k.kind] * k.amount), { pillar: KILAPE_PILLAR[k.kind], group: 'people' }, k.amount));
  });
  return out.sort((a, b) => (b.date + b.order).localeCompare(a.date + a.order));
}
/** Efeito de um movimento da aplicação no saldo da conta onde ela vive. */
const MOVE_CASH = { in: 1, out: -1, value: 1 };

/** Junta a cada entrada de uma conta o saldo com que a conta ficou (`after`). Recebe a lista completa da conta. */
export function withBalance(entries, accountId) {
  let bal = accountBalance(accountId);
  return entries.map((e) => { const after = r2(bal); bal -= e.cash; return { ...e, after }; });
}

/** Saldo de uma conta no fim de um dia: sem os movimentos já registados para depois (ex.: um pagamento agendado). */
export function balanceOn(accountId, iso = todayISO(), entries = ledger(accountId)) {
  return r2(accountBalance(accountId) - entries.reduce((s, e) => (e.date > iso ? s + e.cash : s), 0));
}

/** Saldo de uma conta no fim de cada dia do mês: [fim do mês anterior, dia 1, …, até hoje ou ao fim do mês]. */
export function accountSeries(accountId, mKey, today = todayISO()) {
  const last = mKey === today.slice(0, 7) ? Number(today.slice(8, 10)) : daysInMonth(mKey);
  const entries = ledger(accountId);
  const at = (iso) => balanceOn(accountId, iso, entries);
  const out = [at(`${shiftMonth(mKey, -1)}-31`)];
  for (let d = 1; d <= last; d++) out.push(at(`${mKey}-${String(d).padStart(2, '0')}`));
  return out;
}

/* ----------------------- Filtros ----------------------- */
export const ENTRY_TYPES = { expense: 'Saídas', income: 'Entradas', transfer: 'Entre contas', save: 'Guardado', people: 'Pessoas', adjust: 'Acertos', recurring: 'Repetem-se' };

/** Os tipos de filtro a que uma entrada pertence (um acerto é só acerto: não é despesa nem receita). */
function entryTypes(e) {
  if (e.src === 'transfer') return ['transfer'];
  if (e.src === 'move') return ['save'];
  if (e.src === 'kilape') return ['people'];
  const t = e.rec;
  if (t.kind === 'adjust') return ['adjust'];
  return [t.type, t.personId ? 'people' : '', t.recurringId ? 'recurring' : ''].filter(Boolean);
}

/** Período do filtro → { from, to } (datas ISO; "-31" serve de fim de qualquer mês na comparação de texto). */
export function periodRange(f, mKey, today = todayISO()) {
  const cur = today.slice(0, 7);
  if (f.period === '3m') return { from: `${shiftMonth(cur, -2)}-01`, to: `${cur}-31` };
  if (f.period === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  if (f.period === 'custom' && f.from && f.to) return f.from <= f.to ? { from: f.from, to: f.to } : { from: f.to, to: f.from };
  return { from: `${mKey}-01`, to: `${mKey}-31` };
}

/** Chave de uma subcategoria nos filtros: a mesma subcategoria pode existir em duas categorias. */
export const subKey = (cat, sub) => cat + '›' + sub;

/**
 * Tipos: basta um (ou). Categorias, subcategorias e valor: têm de bater todos (e).
 * Subcategorias escolhidas numa categoria afinam só essa categoria.
 */
export function matchFilter(e, f) {
  if (f.types.length && !entryTypes(e).some((k) => f.types.includes(k))) return false;
  if (f.cats.length && !(e.src === 'tx' && f.cats.includes(e.rec.category))) return false;
  const subs = f.subs || [];
  if (subs.length && e.src === 'tx') {
    const mine = subs.filter((k) => k.startsWith(e.rec.category + '›'));
    if (mine.length && !mine.includes(subKey(e.rec.category, e.rec.sub || ''))) return false;
  }

  if (f.min > 0 && e.amount < f.min) return false;
  if (f.max > 0 && e.amount > f.max) return false;
  return true;
}

/** Quantos filtros estão ligados (para o "Filtros · 2"). O período só conta se não for o mês do ecrã. */
export function filterCount(f) {
  return (f.period !== 'month' ? 1 : 0) + f.types.length + f.cats.length + (f.subs || []).length + (f.min > 0 ? 1 : 0) + (f.max > 0 ? 1 : 0);
}


/* ----------------------- Resumos ----------------------- */
/**
 * Totais de uma lista: o que entrou e saiu na linha financeira (in/out, com pessoas), o consumo
 * (income/spend, sem pessoas) e o que entrou/saiu do saldo.
 */
export function totals(entries) {
  return {
    count: entries.length,
    in: sum(entries, (e) => (e.pillar === 'in' ? e.value : 0)),
    out: sum(entries, (e) => (e.pillar === 'out' ? e.value : 0)),
    income: sum(entries, (e) => e.income),
    spend: sum(entries, (e) => e.spend),
    cashIn: sum(entries, (e) => (e.cash > 0 ? e.cash : 0)),
    cashOut: sum(entries, (e) => (e.cash < 0 ? -e.cash : 0))
  };
}

export const inMonth = (entries, mKey) => entries.filter((e) => e.date.slice(0, 7) === mKey);

/** Gasto de cada dia do mês (índice 0 = dia 1). */
export function dailySpend(entries, mKey) {
  const v = Array(daysInMonth(mKey)).fill(0);
  inMonth(entries, mKey).forEach((e) => { if (e.spend) v[Number(e.date.slice(8, 10)) - 1] += e.spend; });
  return v.map(r2);
}

/**
 * Gasto até ao mesmo dia no mês anterior (o mês atual vai a meio: comparar o mês inteiro seria injusto).
 * Num mês passado compara-se o mês todo. null se o mês anterior não tem gastos.
 */
export function paceVsLastMonth(entries, mKey, today = todayISO()) {
  const partial = mKey === today.slice(0, 7);
  const day = partial ? Number(today.slice(8, 10)) : daysInMonth(mKey);
  const prevKey = shiftMonth(mKey, -1);
  const prev = dailySpend(entries, prevKey);
  if (!prev.some(Boolean)) return null;
  const upTo = (v) => r2(v.slice(0, day).reduce((s, x) => s + x, 0));
  const now = upTo(dailySpend(entries, mKey));
  const before = partial ? upTo(prev) : r2(prev.reduce((s, x) => s + x, 0));
  return { partial, day, prevKey, now, prev: before, diff: r2(now - before) };
}

/**
 * Escala das barras por dia: linear até ao maior valor. Se um dia é mais de 2,5× o segundo (a renda, por exemplo),
 * a escala vai até ao segundo e esse dia leva um corte, para não esmagar os outros. Devolve { cap, broken }.
 */
export function barScale(values) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => b - a);
  if (!sorted.length) return { cap: 1, broken: [] };
  const [a, b = 0] = sorted;
  const cap = b > 0 && a > 2.5 * b ? b * 1.15 : a;
  return { cap, broken: values.map((v, i) => (v > cap ? i : -1)).filter((i) => i >= 0) };
}

/** O que falta pagar este mês nas recorrentes (contas fixas): { count, total }. */
export function billsDue(mKey) {
  const items = recItems(mKey).filter((i) => !i.paid && !i.income);
  return { count: items.length, total: sum(items, (i) => i.amount) };
}

/* ----------------------- Pesquisa ----------------------- */
function hay(e) {
  const r = e.rec;
  const accs = e.src === 'transfer' ? [r.fromId, r.toId] : [r.accountId];
  const person = r.personId ? personById(r.personId) : null;
  const pot = e.src === 'move' ? potById(r.potId) : null;
  const int = String(Math.round(e.amount));
  return norm([r.description, r.category, r.sub, ...(r.items || []).map((i) => i && i.name), r.note, person && person.name, pot && pot.name,
    ...accs.map((id) => (accountById(id) || {}).name), int, int.replace(/\B(?=(\d{3})+(?!\d))/g, '.'), String(e.amount).replace('.', ',')].join(' '));
}

/**
 * Entradas onde aparecem todas as palavras (descrição, produtos, categoria, subcategoria, nota, pessoa,
 * aplicação, conta ou valor), desde `from`. Um "#" à frente não conta ("#viagem" procura "viagem", também nas notas).
 */
export function searchLedger(query, from = '') {
  const words = norm(query).split(/\s+/).map((w) => w.replace(/^#+/, '')).filter(Boolean);
  if (!words.length) return [];
  return ledger().filter((e) => e.date >= from && words.every((w) => hay(e).includes(w)));
}

/**
 * A resposta da pesquisa: quanto gastas (ou recebes) nisso. Mede o gasto se for o maior, senão a receita.
 * bars = um valor por mês, do primeiro resultado até ao mês atual (no máximo os últimos 12).
 */
export function searchSummary(entries, today = todayISO()) {
  const t = totals(entries);
  const measure = t.spend >= t.income ? 'spend' : 'income';
  const hits = entries.filter((e) => e[measure] > 0);
  if (!hits.length) return null;
  const cur = today.slice(0, 7);
  const first = hits.reduce((m, e) => (e.date < m ? e.date : m), hits[0].date);
  const months = [];
  for (let k = first.slice(0, 7); k <= cur && months.length < 600; k = shiftMonth(k, 1)) months.push(k);
  const byMonth = months.map((key) => ({ key, value: sum(hits.filter((e) => e.date.slice(0, 7) === key), (e) => e[measure]) }));
  const top = byMonth.reduce((m, x) => (x.value > m.value ? x : m), byMonth[0]);
  return { measure, total: t[measure], count: hits.length, first, months: months.length, perMonth: r2(t[measure] / months.length), bars: byMonth.slice(-12), top };
}

/* ----------------------- Os teus habituais ----------------------- */
/**
 * Movimentos que repetes (a mesma descrição e categoria pelo menos 2 vezes nos últimos 90 dias), dos mais
 * frequentes para os menos. Cada um traz o valor, a conta e a descrição da última vez.
 */
export function habits(type, today = todayISO(), limit = 6) {
  const since = addDays(today, -90);
  const groups = new Map();
  STATE.transactions.forEach((t) => {
    if (t.type !== type || t.date < since || t.date > today || !t.description || t.recurringId || t.kind === 'adjust' || t.forgiveId || t.offBook) return;
    const key = norm(t.description).trim() + '|' + t.category;
    const g = groups.get(key);
    if (!g) groups.set(key, { last: t, count: 1 });
    else { g.count++; if ((t.date + t.id) > (g.last.date + g.last.id)) g.last = t; }
  });
  return [...groups.values()].filter((g) => g.count >= 2)
    .sort((a, b) => b.count - a.count || b.last.date.localeCompare(a.last.date))
    .slice(0, limit)
    .map(({ last, count }) => ({ description: last.description, category: last.category, sub: last.sub || '', amount: last.amount, accountId: last.accountId, items: last.items || null, count }));
}
