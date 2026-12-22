/* =========================================================
   core/memo.js — Contas guardadas até os dados mudarem. Cada ecrã faz as mesmas perguntas dezenas de vezes (o saldo de um
   dia, o gasto de um mês): percorrer todos os movimentos em cada uma tornava o app lento num telemóvel modesto.
   ========================================================= */

import { STATE } from './state.js';

/**
 * O resultado de `make()`, guardado enquanto as listas `names` do STATE forem as mesmas. Quem grava troca a lista
 * (nunca muda um registo lá dentro), por isso basta ver se a lista é outra. O resultado é partilhado: só para ler.
 */
export function fromState(names, make) {
  let seen = null, value;
  return () => {
    if (!seen || names.some((k, i) => STATE[k] !== seen[i].list || STATE[k].length !== seen[i].size)) {
      value = make();
      seen = names.map((k) => ({ list: STATE[k], size: STATE[k].length }));
    }
    return value;
  };
}

/** Uma lista repartida por `key(x)`, cada parte pela mesma ordem: Map(chave → [x, …]). */
export function groupBy(list, key) {
  const by = new Map();
  list.forEach((x) => {
    const k = key(x), part = by.get(k);
    if (part) part.push(x); else by.set(k, [x]);
  });
  return by;
}

/** `make(registo)`, guardado com o registo: um que não mudou não se volta a calcular, mesmo depois de gravar outro. */
export function fromRecord(make) {
  const kept = new WeakMap();
  return (rec) => {
    let value = kept.get(rec);
    if (value === undefined) kept.set(rec, value = make(rec));
    return value;
  };
}

/** O mesmo que `groupBy`, guardado com a própria lista. `make(lista)` diz como repartir. */
export function fromList(make) {
  const kept = new WeakMap();
  return (list) => {
    const hit = kept.get(list);
    if (hit && hit.size === list.length) return hit.value;
    const value = make(list);
    kept.set(list, { size: list.length, value });
    return value;
  };
}
