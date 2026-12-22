/* =========================================================
   data/save.js — Gravar: tudo o que pertence ao mesmo gesto vai numa só gravação (ou fica tudo, ou nada), e o STATE
   fica logo com o que se gravou. Fora de data/, ninguém fala com a base de dados.
   ========================================================= */

import { uncheckOps } from '../core/reconciled.js';
import { STATE } from '../core/state.js';
import { DB } from './db.js';
import { applyOps, loadState } from './load.js';

/** `ops` = [['put', tabela, registo], ['delete', tabela, chave], …]. */
export async function save(ops) {
  await DB.batch(ops);
  if (!applyOps(ops)) await loadState();
}

/**
 * Apaga um movimento ou uma transferência; as contas conferidas nesse dia (`hit`) deixam de o estar.
 * Devolve a função que desfaz tudo (null se o registo já não existia).
 */
export async function deleteRecord(store, id, hit = []) {
  const rec = STATE[store].find((x) => x.id === id);
  const before = hit.map((a) => ({ ...a })); // para desfazer: as contas voltam a estar conferidas
  await save([...uncheckOps(hit), ['delete', store, id]]);
  return rec ? () => save([['put', store, rec], ...before.map((a) => ['put', 'accounts', a])]) : null;
}
