/* =========================================================
   shared/reconciled.js — Perguntar antes de mexer em dias já conferidos de uma conta (as regras estão em core/reconciled.js).
   ========================================================= */

import { dayMon } from '../core/dates.js';
import { reconciledHits, uncheckOps } from '../core/reconciled.js';
import { escapeHtml } from './dom.js';
import { askConfirm } from './sheet.js';

/**
 * Antes de mexer no dinheiro de dias já conferidos: `moves` = [{ accountId, date, fresh }] (o antes e o depois do movimento;
 * `fresh`: é um movimento novo). Sem contas conferidas nesses dias, segue. Senão pergunta; se continuares, essas contas
 * deixam de estar conferidas (o saldo conferido deixa de bater). Devolve as gravações a juntar às do movimento
 * (ver data/), para ficar tudo ou nada; cancelar devolve null.
 */
export async function confirmReconciled(moves) {
  const hit = reconciledHits(moves);
  if (!hit.length) return [];
  const ok = await askConfirm(`O saldo de ${hitNames(hit)} foi conferido${hitWhen(hit)}.`, 'Continuar', false,
    'Isto muda um dia que já conferiste, e o saldo conferido deixa de bater. Se continuares, a conta deixa de estar conferida; podes conferir outra vez a seguir.');
  return ok ? uncheckOps(hit) : null;
}

const hitNames = (hit) => hit.map((a) => `<b>${escapeHtml(a.name)}</b>`).join(' e ');
const hitWhen = (hit) => (hit.length === 1 ? ` a ${dayMon(hit[0].checkedAt)}` : '');
/** Frase para juntar a outra confirmação (ex.: eliminar), quando mexe em dias conferidos. */
export const reconciledNote = (hit) => (hit.length ? ` O saldo de ${hitNames(hit)} foi conferido${hitWhen(hit)} e deixa de bater: a conta deixa de estar conferida.` : '');
