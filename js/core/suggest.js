/* =========================================================
   core/suggest.js — A categoria sugerida ao registar: a app escolhe pela descrição, tu só corriges.
   ========================================================= */

import { guessCatIcon } from './cat-rules.js';
import { catList, catSubs } from './categories.js';
import { norm } from './format.js';
import { STATE } from './state.js';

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
  const d = norm(description).trim();
  if (d.length < 3) return null;
  const cats = catList(type);
  const names = new Set(cats.map((c) => c.name));
  const past = STATE.transactions.filter((t) => t.type === type && t.description && names.has(t.category));
  const exact = past.find((t) => norm(t.description).trim() === d);
  if (exact) return exact.category;
  const w = firstWord(d);
  if (w.length >= 3) {
    const count = {};
    past.forEach((t) => { if (firstWord(norm(t.description).trim()).startsWith(w)) count[t.category] = (count[t.category] || 0) + 1; });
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
  const d = norm(description).trim();
  const subs = catSubs(category, type);
  if (d.length < 3 || !subs.length) return null;
  const past = STATE.transactions.filter((t) => t.type === type && t.category === category && t.sub && subs.includes(t.sub) && t.description);
  const exact = past.find((t) => norm(t.description).trim() === d);
  if (exact) return exact.sub;
  const w = firstWord(d);
  if (w.length < 3) return null;
  const count = {};
  past.forEach((t) => { if (firstWord(norm(t.description).trim()).startsWith(w)) count[t.sub] = (count[t.sub] || 0) + 1; });
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}
