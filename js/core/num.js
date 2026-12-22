/* =========================================================
   core/num.js — As contas com dinheiro: arredondar aos cêntimos e somar sem acumular restos.
   ========================================================= */

/** Aos cêntimos. */
export const r2 = (v) => Math.round(v * 100) / 100;

/** A soma de `f(x)` numa lista, aos cêntimos. */
export const sumOf = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));
