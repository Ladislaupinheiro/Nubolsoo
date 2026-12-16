/* =========================================================
   actions.js — Delegação de eventos: liga os elementos com
   [data-action] às funções dos módulos de vista e de dados.
   Único módulo com conhecimento de "todas" as vistas — é a
   sua responsabilidade (SRP): interpretar a ação, não executá-la.
   ========================================================= */

import { currentMonthKey, formatKz, shiftMonth } from './core/format.js';
import { STATE, UI, emptyFilter } from './core/state.js';
import { applyPendingUpdate, hideUpdateBanner } from './app-update.js';
import { exportData, importDataFromFile, wipeAllData } from './data-io.js';
import { render } from './router.js';
import { askConfirm, closeSheet } from './ui/sheet.js';
import { showToast } from './ui/toast.js';
import { escapeHtml, qs } from './core/dom.js';
import { setThemePref } from './core/theme.js';
import { openThemeSheet } from './views/theme-sheet.js';
import { openProfileSheet } from './views/profile.js';
import { openCategoriesSheet, openCategorySheet } from './views/categories.js';
import { openTagSheet, openTagsSheet } from './views/tags.js';
import { clearReconciled, reconciledHits, reconciledNote } from './views/form-parts.js';
import { openSecuritySheet, openPinFormSheet, showLockScreen } from './views/security-sheet.js';
import { setTab } from './views/nav.js';
import { openDailySheet, openFilterSheet } from './views/transactions.js';
import { openFlowSheet } from './views/bi.js';
import { openCheckSheet, openTransactionSheet, openTransferSheet, repeatTransaction } from './views/tx-form.js';
import { openBudgetPlanSheet, openCatsSheet, openPaceSheet } from './views/budget.js';
import { openMonthAheadSheet, openTodoSheet } from './views/dashboard.js';
import {
  deletePerson, openEntrySheet, openForgiveSheet, openLoanTermsSheet, openPerson, openPersonEditSheet, openRegisterSheet,
  openRemindSheet, openSettleSheet, openSupportSheet
} from './views/people.js';
import {
  deleteGoal, deletePot, openGoal, openGoalSaveSheet, openGoalSheet, openLinkPotSheet, openPot, openPotGoalSheet,
  openPotMoveEditSheet, openPotMoveSheet, openPotSheet, setPotGoal
} from './views/savings.js';
import { loadState } from './core/state.js';
import { subKey } from './core/ledger.js';
import { openAccountsSheet, openAccountSheet, openAdjustInfoSheet } from './views/accounts.js';
import { openLinkSheet, openRecurringFormSheet, openSettleOccurrenceSheet } from './views/recurring.js';
import { openAllRulesSheet, openBalanceSheet, openNextSheet } from './views/bills.js';
import { candidateTx, unlinkTx } from './core/rec-match.js';
import { isOccurrencePaid, settleOccurrence, unsettleOccurrence } from './core/recurring.js';
import { suggestionStart, suggestions } from './core/rec-insights.js';

/* Tocar duas vezes nunca faz duas vezes: uma ação só volta a correr quando a anterior acabou, e um formulário
   acabado de enviar não se envia outra vez. Vale para todas as folhas (a captura corre antes do submit de cada uma). */
const running = new Set();
const sentAt = new WeakMap();

document.addEventListener('submit', (e) => {
  const now = Date.now();
  if (now - (sentAt.get(e.target) || 0) < 700) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  sentAt.set(e.target, now);
}, true);

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  const key = JSON.stringify(t.dataset);
  if (running.has(key)) { e.preventDefault(); return; }
  running.add(key);
  try { await runAction(e, t); } finally { running.delete(key); }
});

async function runAction(e, t) {
  const action = t.dataset.action;

  if (action === 'nav') { e.preventDefault(); setTab(t.dataset.tab); return; }
  if (action === 'nav-more') { e.preventDefault(); closeSheet(); UI.tab = t.dataset.tab; UI.personId = null; UI.potId = null; UI.goalId = null; location.hash = '#/' + UI.tab; render(); window.scrollTo(0, 0); return; }
  if (action === 'close-sheet') { closeSheet(); return; }
  // Botões dentro de uma folha que levam a outro sítio (ex.: "O que tens de tratar"): fecham-na primeiro.
  if (t.hasAttribute('data-close-sheet') && qs('#sheetOverlay')) closeSheet();

  if (action === 'open-tx-sheet') {
    const tx = t.dataset.id ? STATE.transactions.find((x) => x.id === t.dataset.id) : null;
    if (tx && tx.kind === 'adjust') openAdjustInfoSheet(tx);
    else if (tx && tx.forgiveId) openEntrySheet(tx.forgiveId); // apoio de um kilape perdoado: edita-se pelo perdão
    else openTransactionSheet(tx, null, t.dataset.account ? { accountId: t.dataset.account } : null);
    return;
  }
  if (action === 'delete-tx') {
    const tx = STATE.transactions.find((x) => x.id === t.dataset.id);
    const adj = tx && tx.kind === 'adjust';
    const what = tx ? `${tx.type === 'income' ? '+' : '−'}${formatKz(tx.amount)}${tx.description ? ` · ${escapeHtml(tx.description)}` : ''}. ` : '';
    const hit = tx && !tx.offBook ? reconciledHits([{ accountId: tx.accountId, date: tx.date }]) : [];
    if (await askConfirm(adj ? 'Apagar este acerto?' : 'Apagar este movimento?', 'Apagar', true,
      (adj ? `${what}O saldo da conta volta ao que o app calculava antes do acerto.` : `${what}Não dá para desfazer.`) + reconciledNote(hit))) {
      await clearReconciled(hit);
      await DB.delete('transactions', t.dataset.id);
      await loadState();
      closeSheet();
      if (t.dataset.from === 'accounts') openAccountsSheet();
      render();
      showToast(adj ? 'Acerto apagado' : 'Movimento apagado');
    }
    return;
  }
  if (action === 'tx-month-prev') { UI.txMonth = shiftMonth(UI.txMonth, -1); render(); return; }
  if (action === 'tx-month-next') { UI.txMonth = shiftMonth(UI.txMonth, 1); render(); return; }
  // Movimentos: conta, filtros, pesquisa e as ações de um movimento
  if (action === 'tx-account') { UI.txAccount = t.dataset.id || null; UI.txLimit = 80; render(); return; }
  if (action === 'tx-filters') { openFilterSheet(); return; }
  if (action === 'tx-daily') { openDailySheet(); return; }
  if (action === 'tx-quick') {
    const types = UI.txFilter.types;
    UI.txFilter = { ...UI.txFilter, types: types.includes(t.dataset.type) ? types.filter((k) => k !== t.dataset.type) : [...types, t.dataset.type] };
    UI.txLimit = 80;
    render();
    return;
  }
  if (action === 'tx-clear-filters') { UI.txFilter = emptyFilter(); UI.txLimit = 80; render(); return; }
  if (action === 'tx-more') { UI.txLimit += 80; render(); return; }
  if (action === 'tx-search') { UI.txSearch = true; UI.txLimit = 80; render(); window.scrollTo(0, 0); return; }
  if (action === 'tx-search-close') { UI.txSearch = false; UI.txLimit = 80; render(); window.scrollTo(0, 0); return; }
  if (action === 'tx-find') {
    closeSheet();
    UI.tab = 'transacoes'; UI.txSearch = true; UI.txQuery = t.dataset.q || ''; UI.txLimit = 80;
    location.hash = '#/transacoes';
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (action === 'rec-all') { openAllRulesSheet(); return; }
  if (action === 'rec-balance') { openBalanceSheet(); return; }
  if (action === 'rec-next') { openNextSheet(); return; }
  if (action === 'tx-unlink') {
    const tx = STATE.transactions.find((x) => x.id === t.dataset.id);
    if (!tx) return;
    await unlinkTx(tx);
    closeSheet();
    render();
    showToast('Desligado: a recorrente volta a ficar por marcar', 'info');
    return;
  }
  if (action === 'tx-repeat') { const tx = STATE.transactions.find((x) => x.id === t.dataset.id); if (tx) repeatTransaction(tx); return; }
  if (action === 'tx-check') { openCheckSheet(t.dataset.id, { from: t.dataset.from }); return; }
  if (action === 'open-transfer') {
    const tr = t.dataset.id ? STATE.transfers.find((x) => x.id === t.dataset.id) : null;
    openTransferSheet(tr, { from: t.dataset.from });
    return;
  }

  if (action === 'budget-month-prev') { UI.budgetMonth = shiftMonth(UI.budgetMonth, -1); render(); return; }
  if (action === 'budget-month-next') { UI.budgetMonth = shiftMonth(UI.budgetMonth, 1); render(); return; }
  if (action === 'budget-plan') { openBudgetPlanSheet(t.dataset.fill); return; }
  if (action === 'budget-pace') { openPaceSheet(); return; }
  if (action === 'budget-cats') { openCatsSheet(); return; }
  // Uma categoria: abre por cima do Orçamento (voltar = ‹ no topo), no mês que se está a ver.
  if (action === 'budget-cat') { UI.budgetCat = t.dataset.cat; render(); window.scrollTo(0, 0); return; }
  if (action === 'budget-cat-close') { UI.budgetCat = null; render(); window.scrollTo(0, 0); return; }


  // Início
  if (action === 'todo-all') { openTodoSheet(); return; }
  if (action === 'month-ahead') { openMonthAheadSheet(); return; }

  if (action === 'pay-occurrence') {
    const { id, date } = t.dataset;
    const rule = STATE.recurring.find((r) => r.id === id);
    if (!rule) return;
    if (isOccurrencePaid(rule, date)) {
      await unsettleOccurrence(id, date);
      showToast('Desfeito', 'info');
      render();
      return;
    }
    const settle = async () => {
      if (rule.variable) { openSettleOccurrenceSheet(rule, date); return; }
      await settleOccurrence(id, date);
      showToast(`${rule.type === 'income' ? 'Recebido' : 'Pago'}: ${rule.description || rule.category}.`, 'ok', async () => {
        await unsettleOccurrence(id, date);
        render();
      });
      render();
    };
    // Já registado à mão? Liga em vez de criar outro (nada conta a dobrar).
    const found = candidateTx(rule, date);
    if (found) { openLinkSheet(rule, date, found, settle); return; }
    await settle();
    return;
  }
  if (action === 'bills-month-prev') { UI.billsMonth = shiftMonth(UI.billsMonth, -1); render(); return; }
  if (action === 'bills-month-next') { UI.billsMonth = shiftMonth(UI.billsMonth, 1); render(); return; }
  // Recorrentes: uma regra abre por cima da lista (voltar = ‹ no topo).
  if (action === 'rec-open') { UI.recRule = t.dataset.id; render(); window.scrollTo(0, 0); return; }
  if (action === 'rec-close') { UI.recRule = null; render(); window.scrollTo(0, 0); return; }
  if (action === 'rec-done-toggle') { UI.recDoneOpen = !UI.recDoneOpen; render(); return; }
  if (action === 'rec-idea') { openRecurringFormSheet(null, t.dataset.type, { description: t.dataset.name || '', ...(t.dataset.cat ? { category: t.dataset.cat } : {}) }); return; }
  if (action === 'rec-transfer') { openTransferSheet(null, { draft: { amount: Number(t.dataset.amount), fromId: t.dataset.from, toId: t.dataset.to } }); return; }
  if (action === 'rec-goal') { openGoalSheet(null, { name: t.dataset.name, target: Number(t.dataset.amount), deadline: t.dataset.date }); return; }
  if (action === 'rec-suggest-add') {
    const s = suggestions(undefined, 99).find((x) => x.key === t.dataset.key);
    if (s) openRecurringFormSheet(null, s.type, { description: s.name, amount: s.amount, category: s.category, start: suggestionStart(s), accountId: s.accountId });
    return;
  }
  if (action === 'rec-suggest-no') {
    STATE.recDismissed = [...new Set([...(STATE.recDismissed || []), t.dataset.key])];
    await DB.put('settings', { key: 'recDismissed', keys: STATE.recDismissed });
    render();
    showToast('Não volta a aparecer');
    return;
  }
  if (action === 'rec-use-amount' || action === 'rec-toggle') {
    const rule = STATE.recurring.find((r) => r.id === t.dataset.id);
    if (!rule) return;
    const next = action === 'rec-toggle' ? { ...rule, active: rule.active === false } : { ...rule, amount: Number(t.dataset.amount) };
    await DB.put('recurring', next);
    await loadState();
    render();
    showToast(action === 'rec-toggle' ? (next.active ? 'Retomada' : 'Pausada: deixa de aparecer nos meses') : `Daqui para a frente: ${formatKz(next.amount)}`);
    return;
  }

  // Pessoas: kilapes e apoio
  if (action === 'pp-register') { openRegisterSheet({ kind: t.dataset.kind, personId: t.dataset.personId }); return; }
  if (action === 'open-person') { openPerson(t.dataset.id); return; }
  if (action === 'pp-settle') { openSettleSheet(t.dataset.id); return; }
  if (action === 'pp-forgive') { openForgiveSheet(t.dataset.id); return; }
  if (action === 'pp-remind') { openRemindSheet(t.dataset.id, 'remind'); return; }
  if (action === 'pp-statement') { openRemindSheet(t.dataset.id, 'statement'); return; }
  if (action === 'loan-terms') { openLoanTermsSheet(t.dataset.id); return; }
  if (action === 'edit-kilape-entry') { openEntrySheet(t.dataset.id); return; }
  if (action === 'pp-new-person') { openPersonEditSheet(); return; }
  if (action === 'edit-person') { openPersonEditSheet(t.dataset.id); return; }
  if (action === 'delete-person') { await deletePerson(t.dataset.id); return; }
  if (action === 'people-filter') { UI.peopleFilter = t.dataset.f; render(); return; }
  if (action === 'person-show-all') { UI.personShowAll = true; render(); return; }
  if (action === 'pp-support') { openSupportSheet(); return; }

  // Futuro: metas (destino) e aplicações (veículo)
  if (action === 'new-goal') { openGoalSheet(); return; }
  if (action === 'new-emergency') { openGoalSheet(null, { name: 'Reserva', target: Number(t.dataset.amount) || 0, emergency: true }); return; }
  if (action === 'goal-moves-all') { UI.goalMovesAll = true; render(); return; }
  if (action === 'open-goal') { openGoal(t.dataset.id); return; }
  if (action === 'edit-goal') { openGoalSheet(t.dataset.id); return; }
  if (action === 'delete-goal') { await deleteGoal(t.dataset.id); return; }
  if (action === 'goal-save') { openGoalSaveSheet(t.dataset.id); return; }
  if (action === 'goal-link-pot') { openLinkPotSheet(t.dataset.id); return; }
  if (action === 'pot-goal') { openPotGoalSheet(t.dataset.id); return; }
  if (action === 'pot-set-goal') { await setPotGoal(t.dataset.id, t.dataset.goal); return; }
  if (action === 'new-pot') { openPotSheet(null, t.dataset.goalId || null); return; }
  if (action === 'open-pot') { openPot(t.dataset.id); return; }
  if (action === 'edit-pot') { openPotSheet(t.dataset.id); return; }
  if (action === 'pot-move') { openPotMoveSheet(t.dataset.id, t.dataset.kind); return; }
  if (action === 'edit-pot-move') { openPotMoveEditSheet(t.dataset.id); return; }
  if (action === 'delete-pot') { await deletePot(t.dataset.id); return; }

  if (action === 'open-accounts-sheet') { openAccountsSheet(); return; }
  if (action === 'open-account-sheet') {
    openAccountSheet(t.dataset.id ? STATE.accounts.find((a) => a.id === t.dataset.id) : null);
    return;
  }
  if (action === 'delete-account') {
    const id = t.dataset.id;
    if (STATE.accounts.length <= 1) { showToast('Precisas de pelo menos uma conta', 'warn'); return; }
    if (STATE.transactions.some((x) => x.accountId === id) || STATE.transfers.some((x) => x.fromId === id || x.toId === id)
      || [STATE.recurring, STATE.kilapes, STATE.savingMoves].some((list) => list.some((x) => x.accountId === id))) {
      showToast('Esta conta já está em uso: não dá para a apagar.', 'warn'); return;
    }
    if (await askConfirm('Apagar esta conta?', 'Apagar', true, `${escapeHtml(STATE.accounts.find((a) => a.id === id)?.name || '')} sai da lista. Não dá para desfazer.`)) {
      await DB.delete('accounts', id);
      if (UI.txAccount === id) UI.txAccount = null;
      await loadState();
      closeSheet();
      openAccountsSheet();
      render();
      showToast('Conta apagada');
    }
    return;
  }
  if (action === 'delete-transfer') {
    const tr = STATE.transfers.find((x) => x.id === t.dataset.id);
    const hit = tr ? reconciledHits([{ accountId: tr.fromId, date: tr.date }, { accountId: tr.toId, date: tr.date }]) : [];
    if (await askConfirm('Apagar esta transferência?', 'Apagar', true, 'Os saldos das duas contas voltam ao que eram.' + reconciledNote(hit))) {
      await clearReconciled(hit);
      await DB.delete('transfers', t.dataset.id);
      await loadState();
      closeSheet();
      if (t.dataset.from === 'accounts') openAccountsSheet();
      render();
      showToast('Transferência apagada');
    }
    return;
  }

  if (action === 'open-recurring-form') {
    openRecurringFormSheet(t.dataset.id ? STATE.recurring.find((r) => r.id === t.dataset.id) : null);
    return;
  }
  if (action === 'delete-recurring') {
    if (await askConfirm('Apagar esta recorrente?', 'Apagar', true, 'Os movimentos que já criou ficam. Só deixa de aparecer nos próximos meses.')) {
      await DB.delete('recurring', t.dataset.id);
      if (UI.recRule === t.dataset.id) UI.recRule = null;
      await loadState();
      closeSheet();
      render();
      showToast('Recorrente apagada');
    }
    return;
  }

  if (action === 'bi-section') { UI.biSection = t.dataset.value; render(); return; }
  if (action === 'bi-flow') { openFlowSheet(t.dataset.month); return; }
  if (action === 'bi-month-prev') { UI.biMonth = shiftMonth(UI.biMonth, -1); render(); return; }
  if (action === 'bi-month-next') { UI.biMonth = shiftMonth(UI.biMonth, 1); render(); return; }
  if (action === 'bi-year-prev') { UI.biYear -= 1; render(); return; }
  if (action === 'bi-year-next') { UI.biYear += 1; render(); return; }
  // Uma categoria: abre por cima das Análises (voltar = ‹ no topo); o mês é o de onde se tocou.
  if (action === 'bi-cat') { UI.biCat = t.dataset.cat; if (t.dataset.month) UI.biMonth = t.dataset.month; render(); window.scrollTo(0, 0); return; }
  if (action === 'bi-cat-close') { UI.biCat = null; render(); window.scrollTo(0, 0); return; }
  if (action === 'bi-cat-tx') {
    const cat = t.dataset.cat, month = t.dataset.month;
    setTab('transacoes', {
      txAccount: null, txMonth: month,
      txFilter: { ...emptyFilter(), cats: [cat], subs: t.dataset.sub !== undefined ? [subKey(cat, t.dataset.sub)] : [] }
    });
    return;
  }
  if (action === 'bi-cat-plan') { setTab('orcamento', { budgetMonth: currentMonthKey(), budgetCat: t.dataset.cat }); return; }

  if (action === 'open-categories-sheet') { openCategoriesSheet(); return; }
  if (action === 'open-tags-sheet') { openTagsSheet(); return; }
  if (action === 'open-tag') { openTagSheet(t.dataset.tag); return; }
  if (action === 'open-category-sheet') {
    const cat = t.dataset.id ? STATE.categories.find((c) => c.id === t.dataset.id) : null;
    openCategorySheet(cat, t.dataset.type);
    return;
  }
  if (action === 'delete-category') {
    const inUse = STATE.transactions.some((tx) => tx.category === STATE.categories.find((c) => c.id === t.dataset.id)?.name);
    const detail = inUse
      ? 'Os movimentos que já tem ficam com este nome, mas a categoria deixa de aparecer para escolher.'
      : 'Não dá para desfazer.';
    if (await askConfirm('Apagar esta categoria?', 'Apagar', true, detail)) {
      await DB.delete('categories', t.dataset.id);
      await loadState();
      openCategoriesSheet();
      render();
      showToast('Categoria apagada');
    }
    return;
  }

  if (action === 'open-security-sheet') { openSecuritySheet(); return; }
  if (action === 'lock-now') { showLockScreen(); return; }
  if (action === 'open-pin-form') { openPinFormSheet(t.dataset.mode); return; }

  if (action === 'open-profile-sheet') { openProfileSheet(); return; }
  if (action === 'open-theme-sheet') { openThemeSheet(); return; }
  if (action === 'set-theme') { setThemePref(t.dataset.theme); closeSheet(); render(); return; }

  if (action === 'export-data') { await exportData(); return; }
  if (action === 'trigger-import') { qs('#importInput').click(); return; }
  if (action === 'wipe-data') { await wipeAllData(); return; }
  if (action === 'install-app') {
    if (window.deferredInstallPrompt) {
      window.deferredInstallPrompt.prompt();
      window.deferredInstallPrompt = null;
      closeSheet();
    }
    return;
  }

  if (action === 'update-now') {
    applyPendingUpdate();
    hideUpdateBanner();
    return;
  }
  if (action === 'update-later') { hideUpdateBanner(); return; }
}

// Linhas tocáveis que não são <button> (têm um botão lá dentro): Enter e Espaço abrem como um toque.
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-action]')) {
    e.preventDefault();
    e.target.click();
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'importInput' && e.target.files[0]) {
    importDataFromFile(e.target.files[0]);
    e.target.value = ''; // para o mesmo ficheiro poder ser escolhido outra vez
  }
});
