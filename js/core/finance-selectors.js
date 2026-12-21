/* =========================================================
   core/finance-selectors.js — Cálculos financeiros derivados do STATE (saldos e património; as análises do mês e do ano estão em analysis.js).
   ========================================================= */

import { guessCatIcon } from './cat-icons.js';
import { localISO, shiftMonth } from './format.js';
import { kilapeCash } from './kilapes.js';
import { potMovesValue, savingsCash, totalSavings } from './savings.js';
import { STATE } from './state.js';

export function catColor(name, type) {
  const found = STATE.categories.find((c) => c.type === type && c.name === name);
  return found ? found.color : 'c0';
}

export function catList(type) { return STATE.categories.filter((c) => c.type === type); }

/** As subcategorias de uma categoria (pela ordem em que foram criadas). */
export function catSubs(name, type) {
  const c = STATE.categories.find((x) => x.type === type && x.name === name);
  return c && c.subs ? c.subs : [];
}

/* ----------------------- Categoria sugerida (a app escolhe; tu só corriges) ----------------------- */
const normText = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const firstWord = (s) => s.split(/\s+/)[0] || '';
/** Ícones da mesma família: "Almoço" (talheres) cai em Alimentação (carrinho), "Uber" em Transporte, etc. */
const ICON_FAMILY = {
  cart: 'food', utensils: 'food', coffee: 'food', car: 'move', bus: 'move', fuel: 'move',
  heart: 'health', pill: 'health', home: 'house', bolt: 'house', droplet: 'house', wifi: 'comm', phone: 'comm',
  ticket: 'fun', music: 'fun', game: 'fun', cap: 'edu', book: 'edu'
};

/** A categoria que usaste no movimento mais recente deste tipo (sem contar os das recorrentes). */
export function lastUsedCategory(type) {
  const names = new Set(catList(type).map((c) => c.name));
  const t = STATE.transactions.find((x) => x.type === type && !x.recurringId && names.has(x.category));
  return t ? t.category : null;
}

/**
 * Categoria provável para uma descrição. Primeiro o teu histórico: a mesma descrição (a mais recente)
 * ou, a partir de 3 letras, a categoria mais usada com descrições que começam pela mesma palavra.
 * Depois, as palavras-chave ("Uber" → Transporte). Devolve null se não houver pista.
 */
export function suggestCategory(description, type) {
  const d = normText(description);
  if (d.length < 3) return null;
  const cats = catList(type);
  const names = new Set(cats.map((c) => c.name));
  const past = STATE.transactions.filter((t) => t.type === type && t.description && names.has(t.category));
  const exact = past.find((t) => normText(t.description) === d);
  if (exact) return exact.category;
  const w = firstWord(d);
  if (w.length >= 3) {
    const count = {};
    past.forEach((t) => { if (firstWord(normText(t.description)).startsWith(w)) count[t.category] = (count[t.category] || 0) + 1; });
    const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
    if (best) return best[0];
  }
  const key = guessCatIcon(d);
  if (key === 'tag' || key === 'dots') return null;
  const iconOf = (c) => c.icon || guessCatIcon(c.name);
  const same = cats.find((c) => iconOf(c) === key);
  if (same) return same.name;
  const fam = ICON_FAMILY[key];
  const kin = fam ? cats.find((c) => ICON_FAMILY[iconOf(c)] === fam) : null;
  return kin ? kin.name : null;
}

/** Subcategoria provável: a da última vez que usaste esta descrição (ou a mesma primeira palavra) nesta categoria. */
export function suggestSub(description, category, type) {
  const d = normText(description);
  const subs = catSubs(category, type);
  if (d.length < 3 || !subs.length) return null;
  const past = STATE.transactions.filter((t) => t.type === type && t.category === category && t.sub && subs.includes(t.sub) && t.description);
  const exact = past.find((t) => normText(t.description) === d);
  if (exact) return exact.sub;
  const w = firstWord(d);
  if (w.length < 3) return null;
  const count = {};
  past.forEach((t) => { if (firstWord(normText(t.description)).startsWith(w)) count[t.sub] = (count[t.sub] || 0) + 1; });
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}

/* ----------------------- Consultas derivadas do estado ----------------------- */
export function txForMonth(key) { return STATE.transactions.filter((t) => t.date.slice(0, 7) === key); }

/** Movimentos que mexem no saldo das contas: todos menos o apoio de antes de usar a app (offBook). */
const onBook = () => STATE.transactions.filter((t) => !t.offBook);

/* ----------------------- Contas onde vive uma aplicação ----------------------- */
/* Uma aplicação do Futuro pode estar numa conta tua (holdIn: ex.: a Reserva no Bic). Essa conta deixa de contar no
   dinheiro disponível e o saldo dela passa a ser o valor da aplicação (com o que lá guardaste e retiraste);
   no património conta uma só vez, pela aplicação. */

/** A aplicação que vive nesta conta, ou null. */
export function holdingPot(accountId) { return accountId ? STATE.savings.find((p) => p.holdIn === accountId) || null : null; }
export const isHolding = (accountId) => !!holdingPot(accountId);
/** As contas do dia a dia (sem as que guardam uma aplicação); `keep` mantém uma (a do registo que editas). */
export function dailyAccounts(keep) { return STATE.accounts.filter((a) => a.id === keep || !isHolding(a.id)); }

/** O que entrou e saiu de uma conta (sem o saldo inicial nem a aplicação que lá vive), até uma data se dada. */
function ownCash(id, untilISO) {
  let bal = 0;
  const by = (d) => !untilISO || d <= untilISO;
  onBook().forEach((t) => { if (t.accountId === id && by(t.date)) bal += t.type === 'income' ? t.amount : -t.amount; });
  STATE.transfers.forEach((tr) => { if (!by(tr.date)) return; if (tr.toId === id) bal += tr.amount; if (tr.fromId === id) bal -= tr.amount; });
  return bal + movedCash(id, untilISO);
}

/**
 * O saldo inicial de uma conta. Ao registar o que já passou, a conta tem uma âncora ({ date, balance }): o saldo que
 * disseste ter no fim desse dia. O que registas até esse dia já lá estava: conta a história, mas não mexe no saldo de
 * hoje (o saldo inicial é o que falta para lá chegar).
 */
export function openingOf(acc) {
  if (!acc) return 0;
  if (!acc.anchor) return acc.openingBalance || 0;
  return Math.round((acc.anchor.balance - ownCash(acc.id, acc.anchor.date)) * 100) / 100;
}
const openingTotal = () => STATE.accounts.reduce((s, a) => s + openingOf(a), 0);

/** O saldo de uma conta só pelo que lá se registou (sem a aplicação que lá vive), até uma data se dada. */
export function ownBalance(id, untilISO) {
  return openingOf(STATE.accounts.find((a) => a.id === id)) + ownCash(id, untilISO);
}
/** O que está nas contas que guardam aplicações (já conta no Futuro). */
const heldCash = (untilISO) => STATE.accounts.reduce((s, a) => (isHolding(a.id) ? s + ownBalance(a.id, untilISO) : s), 0);

/** Dinheiro disponível: saldo inicial das contas + lançamentos (transferências somam zero), sem as contas que guardam aplicações. */
export function totalBalance() {
  const opening = openingTotal();
  return opening + onBook().reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash() - heldCash();
}

/** Dinheiro que entrou/saiu das contas sem ser receita nem despesa: guardar/retirar das aplicações (Futuro) e kilapes
 *  (emprestar ou pedir emprestado, e os acertos). Opcionalmente só de uma conta e/ou até uma data. */
function movedCash(accountId, untilISO) {
  return savingsCash(accountId, untilISO) + kilapeCash(accountId, untilISO);
}

/** Acertos de saldo (kind 'adjust'): mexem no saldo, mas não são receita nem despesa. */
export const isAdjust = (t) => t.kind === 'adjust';

/**
 * A conta, se o dia `date` já estiver dentro do que foi conferido nela (até checkedAt, inclusive): mexer num
 * movimento desse dia ou de antes faz o saldo conferido deixar de bater. Senão, null.
 */
export function reconciledAccount(accountId, date) {
  const a = STATE.accounts.find((x) => x.id === accountId);
  return a && a.checkedAt && date && date <= a.checkedAt ? a : null;
}

/** Saldo de uma conta: saldo inicial + lançamentos + transferências recebidas − enviadas (+ a aplicação que lá vive). */
export function accountBalance(id) {
  const pot = holdingPot(id);
  return ownBalance(id) + (pot ? potMovesValue(pot.id) : 0);
}

export function accountById(id) { return STATE.accounts.find((a) => a.id === id) || null; }

function balanceUpToMonthEnd(key) {
  const opening = openingTotal();
  return opening + onBook()
    .filter((t) => t.date.slice(0, 7) <= key)
    .reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash(null, key + '-31') - heldCash(key + '-31');
}

/** Património (contas + guardado) no fim de um mês. */
export function netWorthAtMonthEnd(key) { return balanceUpToMonthEnd(key) + totalSavings(key + '-31'); }

/** Saldo das contas no fim de um dia (YYYY-MM-DD). */
function balanceAt(iso) {
  const opening = openingTotal();
  return opening + onBook()
    .filter((t) => t.date <= iso)
    .reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) + movedCash(null, iso) - heldCash(iso);
}

/** Saldo no fim de cada dia do mês até hoje: [fim do mês anterior, dia 1, …, hoje]. */
export function monthBalanceSeries(mKey) {
  const today = Number(localISO().slice(8, 10));
  const prevEnd = `${shiftMonth(mKey, -1)}-31`;
  const out = [balanceAt(prevEnd)];
  for (let d = 1; d <= today; d++) out.push(balanceAt(`${mKey}-${String(d).padStart(2, '0')}`));
  return out;
}
