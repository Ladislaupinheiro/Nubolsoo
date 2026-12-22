/* =========================================================
   data/budget.js — Gravar o plano (o limite de cada categoria).
   ========================================================= */

import { save } from './save.js';

/** Guarda o plano de um mês (vale a partir dele). */
export async function savePlan(mKey, limits) {
  const clean = {};
  Object.entries(limits).forEach(([c, v]) => { if (v > 0) clean[c] = v; });
  await save([['put', 'budgetPlans', { month: mKey, limits: clean }]]);
}
