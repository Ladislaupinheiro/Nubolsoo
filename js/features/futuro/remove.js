/* =========================================================
   features/futuro/remove.js — Apagar uma aplicação ou uma meta.
   ========================================================= */

import { potStats } from '../../core/goals.js';
import { reconciledHits } from '../../core/reconciled.js';
import { goalById, potById, potsOfGoal } from '../../core/savings.js';
import { STATE, UI } from '../../core/state.js';
import { deleteGoalRecord, deletePotRecord } from '../../data/savings.js';
import { escapeHtml } from '../../shared/dom.js';
import { render } from '../../shared/navigate.js';
import { reconciledNote } from '../../shared/reconciled.js';
import { askConfirm } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { openGoal } from './open.js';
import { moneyKz } from './parts.js';

export async function deletePot(potId) {
  const p = potById(potId);
  if (!p) return;
  const moves = STATE.savingMoves.filter((m) => m.potId === p.id);
  const value = potStats(p.id).value;
  const linked = moves.some((m) => m.accountId);
  const msg = `Apagar ${escapeHtml(p.name)}?`;
  const detail = [
    moves.length ? `O histórico sai também (${moves.length} ${moves.length === 1 ? 'movimento' : 'movimentos'}).` : '',
    value > 0 ? `Os <b>${moneyKz(value)}</b> deixam de contar${p.goalId ? ' na meta' : ''}.` : '',
    linked ? 'As contas ligadas voltam ao saldo que teriam sem estes movimentos. Se levantaste o dinheiro, usa antes <b>Retirar</b>.' : ''
  ].filter(Boolean).join(' ');
  const hit = reconciledHits(moves.map((m) => ({ accountId: m.accountId, date: m.date })));
  if (!(await askConfirm(msg, 'Apagar', true, `${detail} ${reconciledNote(hit).trim()}`.trim()))) return;
  await deletePotRecord(p, hit);
  showToast('Aplicação apagada');
  if (p.goalId && goalById(p.goalId)) { openGoal(p.goalId); return; }
  UI.potId = null;
  history.replaceState(null, '', '#/futuro');
  render();
}

export async function deleteGoal(goalId) {
  const goal = goalById(goalId);
  if (!goal) return;
  const pots = potsOfGoal(goal.id);
  const detail = pots.length ? `O dinheiro não se perde: ${pots.length === 1 ? 'a aplicação fica' : `as ${pots.length} aplicações ficam`} no Futuro, sem meta.` : 'Não dá para desfazer.';
  if (!(await askConfirm(`Apagar a meta ${escapeHtml(goal.name)}?`, 'Apagar', true, detail))) return;
  await deleteGoalRecord(goal, pots);
  UI.goalId = null;
  history.replaceState(null, '', '#/futuro');
  render();
  showToast('Meta apagada');
}
