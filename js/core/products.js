/* =========================================================
   core/products.js — O que compras: produtos dentro das compras.
   Uma compra pode ter itens (tx.items = [{ name, qty?, amount }]); o valor do movimento é sempre a soma deles,
   por isso nada conta a dobrar. Uma despesa simples com descrição ("Pão", 500) conta como um produto com esse nome:
   "Quanto gastei em pão?" responde também com o que registaste antes de haver itens.
   Os nomes comparam-se sem maiúsculas nem acentos ("pão" = "Pão"); mostra-se a forma mais usada.
   O canal é a subcategoria (em Alimentação: Praça, Supermercado, Mercado…).
   ========================================================= */

import { MONTH_NAMES, shiftMonth, todayISO } from './dates.js';
import { norm } from './format.js';
import { inMonth, ledger } from './ledger.js';
import { fromRecord } from './memo.js';
import { r2 } from './num.js';
import { STATE } from './state.js';
import { isSpend } from './tx.js';

/** A chave de um produto: minúsculas, sem acentos e sem espaços a mais. */
export const productKey = (name) => norm(name).replace(/\s+/g, ' ').trim();

/** Os produtos de um movimento: os itens, ou a própria descrição numa despesa simples. */
function txProducts(t) {
  if (Array.isArray(t.items) && t.items.length) return t.items.filter((i) => i && i.name && i.amount > 0).map((i) => ({ name: String(i.name).trim(), qty: i.qty > 0 ? i.qty : null, amount: i.amount }));
  const d = String(t.description || '').trim();
  return d ? [{ name: d, qty: null, amount: t.amount }] : [];
}

/** A soma dos itens (o valor de uma compra com produtos). */
export const itemsTotal = (items) => r2(items.reduce((s, i) => s + (Number(i.amount) || 0), 0));

/** A descrição de uma compra com produtos: "Pão, Rebuçados e Bolacha" ou "Pão, Rebuçados e mais 3". */
export function itemsLabel(items) {
  const names = items.map((i) => i.name);
  if (names.length <= 1) return names[0] || '';
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(', ')} e mais ${names.length - 2}`;
}

/**
 * Põe os produtos no movimento: o valor é a soma (nunca conta a dobrar) e, sem descrição, a descrição é a lista dos nomes.
 * Devolve o que falta (texto para mostrar), ou '' se ficou certo.
 */
export function putItems(tx, items) {
  if (items.some((i) => !i.name)) return 'Falta o nome de um produto';
  const priceless = items.find((i) => !(i.amount > 0));
  if (priceless) return `Falta o valor de ${priceless.name}`;
  delete tx.items;
  if (items.length === 1 && !items[0].qty && (!tx.description || norm(tx.description) === norm(items[0].name))) {
    // Um só produto, sem quantidade: é uma despesa simples ("Pão", 500).
    tx.amount = items[0].amount;
    tx.description = items[0].name;
  } else if (items.length) {
    tx.items = items.map((i) => (i.qty ? { name: i.name, qty: i.qty, amount: i.amount } : { name: i.name, amount: i.amount }));
    tx.amount = itemsTotal(items);
    if (!tx.description) tx.description = itemsLabel(items);
  }
  return '';
}

/** Preço de uma unidade numa linha (sem quantidade, a linha é uma unidade). */
const unitOf = (p) => r2(p.amount / (p.qty || 1));

/** Junta mais uma forma de escrever o nome; fica a mais usada. */
function addName(g, name) {
  g.spell[name] = (g.spell[name] || 0) + 1;
  if (!g.name || g.spell[name] > g.spell[g.name]) g.name = name;
}

/** Os produtos de um gasto, cada um com a sua chave. */
const keyed = fromRecord((t) => txProducts(t).map((p) => ({ p, key: productKey(p.name) })));

/**
 * Os produtos que costumas comprar (numa categoria, se dada), dos mais comprados para os menos, com o último preço
 * de uma unidade: [{ key, name, unit, count, last }]. Para os atalhos ao registar e para sugerir o nome.
 */
export function knownProducts(category = '', limit = 8, today = todayISO()) {
  const map = new Map();
  STATE.transactions.forEach((t) => {
    if (!isSpend(t) || t.date > today || (category && t.category !== category)) return;
    keyed(t).forEach(({ p, key }) => {
      if (!key) return;
      const g = map.get(key) || { key, name: '', spell: {}, unit: 0, count: 0, last: '' };
      addName(g, p.name);
      g.count++;
      if (t.date + t.id >= g.last) { g.last = t.date + t.id; g.unit = unitOf(p); }
      map.set(key, g);
    });
  });
  return [...map.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, limit)
    .map(({ key, name, unit, count, last }) => ({ key, name, unit, count, last: last.slice(0, 10) }));
}

/** Os gastos que contam (até hoje), de uma categoria e de um mês se dados. */
const spends = (today, category, mKey) => (mKey ? inMonth(ledger(), mKey) : ledger()).filter((e) => e.src === 'tx' && e.spend && e.date <= today && (!category || e.rec.category === category));

/**
 * O que compras numa categoria num mês: [{ key, name, value, count, qty, channel }], do maior para o menor.
 * `channel`: onde mais o compras (a subcategoria), se houver.
 */
export function categoryProducts(cat, mKey, today = todayISO()) {
  const map = new Map();
  spends(today, cat, mKey).forEach((e) => {
    txProducts(e.rec).forEach((p) => {
      const key = productKey(p.name);
      const g = map.get(key) || { key, name: '', spell: {}, value: 0, count: 0, qty: 0, subs: {} };
      addName(g, p.name);
      g.value = r2(g.value + p.amount);
      g.count++;
      g.qty += p.qty || 1;
      if (e.rec.sub) g.subs[e.rec.sub] = (g.subs[e.rec.sub] || 0) + p.amount;
      map.set(key, g);
    });
  });
  return [...map.values()].map(({ key, name, value, count, qty, subs }) => ({
    key, name, value, count, qty, channel: (Object.entries(subs).sort((a, b) => b[1] - a[1])[0] || [''])[0]
  })).sort((a, b) => b.value - a.value);
}

/** O que, numa categoria e num mês, não tem produto (sem itens e sem descrição). */
export function unnamedSpend(cat, mKey, today = todayISO()) {
  return r2(spends(today, cat, mKey).filter((e) => !txProducts(e.rec).length).reduce((s, e) => s + e.spend, 0));
}

/**
 * Tudo sobre um produto ("Quanto gastei em pão?"), em todas as categorias:
 *   month/year — gasto no mês `mKey` e no ano dele; count, qty — compras e unidades no mês;
 *   unit — preço médio de uma unidade no mês (ou, sem compras no mês, de sempre);
 *   channels — onde o compras (no ano): [{ sub, value, count, qty, unit }]; months — os 12 meses até `mKey`;
 *   buys — as compras, da mais recente: [{ id, date, qty, amount, sub, category, with: [outros produtos] }].
 */
export function productStats(key, mKey, today = todayISO()) {
  const year = mKey.slice(0, 4);
  const hits = [];
  const spell = {};
  spends(today).forEach((e) => {
    const all = txProducts(e.rec);
    all.forEach((p) => {
      if (productKey(p.name) !== key) return;
      spell[p.name] = (spell[p.name] || 0) + 1;
      hits.push({ id: e.rec.id, date: e.date, qty: p.qty, amount: p.amount, sub: e.rec.sub || '', category: e.rec.category, with: all.filter((o) => o !== p).map((o) => o.name) });
    });
  });
  hits.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  const name = Object.entries(spell).sort((a, b) => b[1] - a[1]).map(([n]) => n)[0] || key;
  const inM = hits.filter((h) => h.date.slice(0, 7) === mKey);
  const inY = hits.filter((h) => h.date.slice(0, 4) === year && h.date.slice(0, 7) <= mKey);
  const sum = (l, f) => r2(l.reduce((s, x) => s + f(x), 0));
  const units = (l) => l.reduce((s, h) => s + (h.qty || 1), 0);
  const unitAvg = (l) => (l.length ? r2(sum(l, (h) => h.amount) / units(l)) : 0);
  const ch = new Map();
  inY.forEach((h) => {
    const g = ch.get(h.sub) || { sub: h.sub, value: 0, count: 0, qty: 0 };
    g.value = r2(g.value + h.amount); g.count++; g.qty += h.qty || 1;
    ch.set(h.sub, g);
  });
  const channels = [...ch.values()].map((g) => ({ ...g, unit: r2(g.value / g.qty) })).sort((a, b) => b.value - a.value);
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(mKey, i - 11)).map((k) => ({ key: k, label: MONTH_NAMES[Number(k.slice(5, 7)) - 1].slice(0, 3).toLowerCase(), value: sum(hits.filter((h) => h.date.slice(0, 7) === k), (h) => h.amount) }));
  return {
    key, name, month: sum(inM, (h) => h.amount), year: sum(inY, (h) => h.amount), count: inM.length, qty: units(inM),
    unit: inM.length ? unitAvg(inM) : unitAvg(hits), total: sum(hits, (h) => h.amount), channels, months, buys: hits
  };
}

/** O nome de um produto pela chave, escrito como mais vezes o escreveste. */
export const productName = (key) => productStats(key, todayISO().slice(0, 7)).name;
