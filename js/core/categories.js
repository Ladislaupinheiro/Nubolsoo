/* =========================================================
   core/categories.js — As categorias e subcategorias guardadas.
   ========================================================= */

import { SUPPORT_CAT } from './constants.js';
import { uid } from './ids.js';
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

/** A gravação que cria a categoria (do tipo certo), se ainda não existir. */
export const catOps = (name, type, look = { color: 'c0' }) => (STATE.categories.some((c) => c.type === type && c.name === name) ? []
  : [['put', 'categories', { id: uid(), name, type, ...look }]]);

/** As categorias para escolher, mais a do próprio registo quando ela já foi apagada: editar não a troca por outra. */
export const withOwnCat = (cats, name, type) => (!name || cats.some((c) => c.name === name) ? cats : [{ name, type, gone: true }, ...cats]);

export const supportCatOps = () => catOps(SUPPORT_CAT, 'expense', { color: 'c7', icon: 'care' });
