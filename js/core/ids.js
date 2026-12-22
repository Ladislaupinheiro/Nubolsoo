/* =========================================================
   core/ids.js — O id de um registo novo: começa pela hora (ordena sozinho) e acaba ao acaso.
   ========================================================= */

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
