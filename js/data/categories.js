/* =========================================================
   data/categories.js — Gravar as categorias. Os movimentos, regras e limites guardam-nas pelo nome: ao mudar, acompanham.
   ========================================================= */

import { STATE } from '../core/state.js';
import { save } from './save.js';

/**
 * Guarda a categoria. `old`: como estava; `subMap`: { nomeAntigo: nomeNovo } das subcategorias renomeadas, { nome: null } das tiradas.
 * Devolve true se mudou algum movimento, regra ou limite.
 */
export async function saveCategory(record, old = null, subMap = {}) {
  const refs = old && (old.name !== record.name || Object.keys(subMap).length) ? refOps(old, record.name, subMap) : [];
  await save([['put', 'categories', record], ...refs]);
  return refs.length > 0;
}

/** Passa tudo de `src` para `dst` e apaga `src`. As subcategorias juntam-se, para os movimentos não perderem o detalhe. */
export async function mergeCategories(src, dst) {
  const subs = [...new Set([...(dst.subs || []), ...(src.subs || [])])];
  await save([['put', 'categories', { ...dst, subs }], ...refOps(src, dst.name), ['delete', 'categories', src.id]]);
}

function refOps(old, newName, subMap = {}) {
  const patch = (x) => {
    const out = { ...x, category: newName };
    if (x.sub && x.sub in subMap) { if (subMap[x.sub]) out.sub = subMap[x.sub]; else delete out.sub; }
    return out;
  };
  const ops = [];
  ['transactions', 'recurring'].forEach((store) => STATE[store].filter((x) => x.type === old.type && x.category === old.name)
    .forEach((x) => ops.push(['put', store, patch(x)])));
  if (old.type === 'expense' && newName !== old.name) {
    STATE.budgetPlans.filter((x) => x.limits && x.limits[old.name]).forEach((p) => {
      // Ao juntar, os dois limites somam-se.
      const limits = { ...p.limits, [newName]: (p.limits[newName] || 0) + p.limits[old.name] };
      delete limits[old.name];
      ops.push(['put', 'budgetPlans', { ...p, limits }]);
    });
  }
  return ops;
}
