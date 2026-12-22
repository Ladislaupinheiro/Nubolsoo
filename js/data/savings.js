/* =========================================================
   data/savings.js — Gravar as metas, as aplicações e o que se guarda e retira delas.
   ========================================================= */

import { todayISO } from '../core/dates.js';
import { uid } from '../core/ids.js';
import { uncheckOps } from '../core/reconciled.js';
import { STATE } from '../core/state.js';
import { save } from './save.js';

const now = () => new Date().toISOString();

/** Um movimento novo de uma aplicação: { potId, kind, amount, date, accountId, note }. */
export const newMove = (m) => ({ note: '', ...m, id: uid(), createdAt: now() });
export const putMove = (move, ops = []) => save([...ops, ['put', 'savingMoves', move]]);
export const deleteMove = (m, hit = []) => save([...uncheckOps(hit), ['delete', 'savingMoves', m.id]]);

/** Guarda a meta; `pot`: a aplicação que fica logo ligada a ela. */
export const saveGoal = (goal, pot = null) => save([['put', 'goals', goal], ...(pot ? [['put', 'savings', { ...pot, goalId: goal.id }]] : [])]);

/** Guarda a aplicação; numa nova, `opening` é o que já lá tinhas e `accountId` a conta de onde saiu. */
export const savePot = (pot, opening = 0, accountId = null) => save([
  ['put', 'savings', pot],
  ...(opening > 0 ? [['put', 'savingMoves', newMove({ potId: pot.id, kind: 'in', amount: opening, date: todayISO(), accountId, note: 'Valor inicial' })]] : [])
]);

/** A aplicação simples de uma meta que ainda não tem nenhuma: { pot, ops } para gravar com o primeiro movimento. */
export function newPotFor(goal, color) {
  const pot = { id: uid(), name: goal.name, color, icon: null, invest: 'cash', rate: null, maturity: null, goalId: goal.id, createdAt: todayISO() };
  return { pot, ops: [['put', 'savings', pot]] };
}

/** Liga a aplicação a uma meta (null: a nenhuma). */
export const linkPot = (pot, goalId) => save([['put', 'savings', { ...pot, goalId }]]);

/** Apaga a aplicação e o histórico dela. */
export const deletePotRecord = (pot, hit = []) => save([
  ...uncheckOps(hit),
  ...STATE.savingMoves.filter((m) => m.potId === pot.id).map((m) => ['delete', 'savingMoves', m.id]),
  ['delete', 'savings', pot.id]
]);

/** Apaga a meta; as aplicações dela ficam, sem meta. */
export const deleteGoalRecord = (goal, pots) => save([...pots.map((p) => ['put', 'savings', { ...p, goalId: null }]), ['delete', 'goals', goal.id]]);
