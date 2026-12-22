/* =========================================================
   features/recorrentes/actions.js — O que os botões das Recorrentes fazem: marcar, saltar, pausar, sugerir e apagar.
   ========================================================= */

import { shiftMonth, todayISO } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { suggestions, suggestionStart } from '../../core/rec-insights.js';
import { candidateTx } from '../../core/rec-match.js';
import { isIncome, paidTx, paused, resumed, ruleName, settlePlan } from '../../core/recurring.js';
import { STATE, UI } from '../../core/state.js';
import { dismissRecurring, processRecurring, settleOccurrence, skipOccurrence, unsettleOccurrence } from '../../data/recurring.js';
import { save } from '../../data/save.js';
import { saving } from '../../shared/form.js';
import { render } from '../../shared/navigate.js';
import { confirmReconciled } from '../../shared/reconciled.js';
import { askConfirm, closeSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { openGoalSheet } from '../futuro/index.js';
import { openTransferSheet } from '../movimentos/index.js';
import { openBalanceSheet } from './balance.js';
import { openAllRulesSheet } from './list.js';
import { openNextSheet } from './next.js';
import { openLinkSheet, openRecurringFormSheet, openSettleOccurrenceSheet } from './rule-form.js';

let lastMarked = 0; // quando se marcou (ou desmarcou) a última recorrente

const ruleOf = (t) => STATE.recurring.find((r) => r.id === t.dataset.id) || null;

/** Marca como paga/recebida, ou desmarca se já estava. */
async function payOccurrence(t) {
  // Depois de marcar uma, a lista sobe e a seguinte fica debaixo do dedo: um segundo toque rápido não a marca.
  if (Date.now() - lastMarked < 400) return;
  const { date } = t.dataset;
  const rule = ruleOf(t);
  if (!rule) return;
  const paid = paidTx(rule.id, date);
  if (paid) { await unmark(rule, date, paid); return; }
  // Já registado à mão? Liga em vez de criar outro (nada conta a dobrar).
  const found = candidateTx(rule, date);
  if (found) { openLinkSheet(rule, date, found, () => mark(rule, date)); return; }
  await mark(rule, date);
}

async function mark(rule, date) {
  // O valor muda, ou a data já passou: confirma-se quanto e em que dia foi.
  if (rule.variable || date < todayISO()) { openSettleOccurrenceSheet(rule, date); return; }
  const ops = await confirmReconciled([{ ...settlePlan(rule, date), fresh: true }]);
  if (!ops) return;
  await settleOccurrence(rule.id, date, 0, ops);
  render();
  lastMarked = Date.now();
  showToast(`${isIncome(rule) ? 'Recebido' : 'Pago'}: ${ruleName(rule)}.`, 'ok', () => saving(async () => {
    await unsettleOccurrence(rule.id, date);
    render();
  }));
}

async function unmark(rule, date, paid) {
  // Só apaga o que a recorrente criou; um movimento que escreveste tu fica, desligado dela.
  const ops = paid.byRule ? await confirmReconciled([{ accountId: paid.accountId, date: paid.date }]) : [];
  if (!ops) return;
  const was = await unsettleOccurrence(rule.id, date, ops);
  render();
  lastMarked = Date.now();
  showToast(paid.byRule ? 'Desmarcada: o movimento saiu.' : 'Desmarcada: o movimento fica.', 'info', () => saving(async () => {
    await save(was ? [['put', 'transactions', was]] : []);
    render();
  }));
}

/** "Esta vez não" (e desfazer). */
async function skip(t) {
  const { id, date, undo } = t.dataset;
  const skipping = undo !== '1';
  await skipOccurrence(id, date, skipping);
  render();
  if (!skipping) { showToast('Voltou a contar'); return; }
  showToast('Esta vez não conta.', 'ok', () => saving(async () => { await skipOccurrence(id, date, false); render(); }));
}

async function toggle(t) {
  const rule = ruleOf(t);
  if (!rule) return;
  const next = rule.active === false ? resumed(rule) : paused(rule);
  await save([['put', 'recurring', next]]);
  if (next.active) await processRecurring();
  render();
  showToast(next.active ? 'Retomada' : 'Pausada: deixa de aparecer nos meses');
}

async function useAmount(t) {
  const rule = ruleOf(t);
  if (!rule) return;
  const amount = Number(t.dataset.amount);
  await save([['put', 'recurring', { ...rule, amount }]]);
  render();
  showToast(`Daqui para a frente: ${formatKz(amount)}`);
}

function acceptSuggestion(t) {
  const s = suggestions(undefined, 99).find((x) => x.key === t.dataset.key);
  if (s) openRecurringFormSheet(null, s.type, { description: s.name, amount: s.amount, category: s.category, start: suggestionStart(s), accountId: s.accountId });
}

async function dismissSuggestion(t) {
  await dismissRecurring(t.dataset.key);
  render();
  showToast('Não volta a aparecer');
}

async function remove(t) {
  if (!(await askConfirm('Apagar esta recorrente?', 'Apagar', true, 'Os movimentos que já registaste ficam, como contas fixas. Só deixa de aparecer nos próximos meses.'))) return;
  await save([['delete', 'recurring', t.dataset.id]]);
  if (UI.recRule === t.dataset.id) UI.recRule = null;
  closeSheet();
  render();
  showToast('Recorrente apagada');
}

const page = (change) => { Object.assign(UI, change); render(); window.scrollTo(0, 0); };

export const actions = {
  'pay-occurrence': payOccurrence,
  'rec-skip': skip,
  'rec-toggle': toggle,
  'rec-use-amount': useAmount,
  'open-recurring-form': (t) => openRecurringFormSheet(ruleOf(t)),
  'delete-recurring': remove,

  'bills-month-prev': () => { UI.billsMonth = shiftMonth(UI.billsMonth, -1); render(); },
  'bills-month-next': () => { UI.billsMonth = shiftMonth(UI.billsMonth, 1); render(); },
  // Uma regra abre por cima da lista (voltar = ‹ no topo).
  'rec-open': (t) => page({ recRule: t.dataset.id }),
  'rec-close': () => page({ recRule: null }),
  'rec-done-toggle': () => { UI.recDoneOpen = !UI.recDoneOpen; render(); },
  'rec-all': () => openAllRulesSheet(),
  'rec-balance': () => openBalanceSheet(),
  'rec-next': () => openNextSheet(),

  'rec-idea': (t) => openRecurringFormSheet(null, t.dataset.type, { description: t.dataset.name || '', ...(t.dataset.cat ? { category: t.dataset.cat } : {}) }),
  'rec-suggest-add': acceptSuggestion,
  'rec-suggest-no': dismissSuggestion,
  'rec-transfer': (t) => openTransferSheet(null, { draft: { amount: Number(t.dataset.amount), fromId: t.dataset.from, toId: t.dataset.to } }),
  'rec-goal': (t) => openGoalSheet(null, { name: t.dataset.name, target: Number(t.dataset.amount), deadline: t.dataset.date })
};
