/* =========================================================
   actions.js — Delegação de eventos: liga os elementos com
   [data-action] às funções dos módulos de vista e de dados.
   Único módulo com conhecimento de "todas" as vistas — é a
   sua responsabilidade (SRP): interpretar a ação, não executá-la.
   ========================================================= */

import { formatKz, shiftMonth, todayISO } from './core/format.js';
import { STATE, UI, emptyFilter, thisMonthView } from './core/state.js';
import { applyPendingUpdate, hideUpdateBanner } from './app-update.js';
import { exportData, importDataFromFile, wipeAllData } from './data-io.js';
import { render } from './router.js';
import { saving } from './ui/form.js';
import { askConfirm, closeSheet } from './ui/sheet.js';
import { holdOk } from './ui/hold.js';
import { showToast } from './ui/toast.js';
import { qs } from './core/dom.js';
import { setThemePref } from './core/theme.js';
import { endPastOps, pastSummary, startPastOps } from './core/past.js';
import { installLater, openInstall } from './views/install.js';
import { openThemeSheet } from './views/theme-sheet.js';
import { openProfileSheet } from './views/profile.js';
import { openCategoriesSheet, openCategorySheet } from './views/categories.js';

import { confirmReconciled, reconciledHits, reconciledNote, uncheckOps } from './views/form-parts.js';
import { openSecuritySheet, openPinFormSheet, showLockScreen } from './views/security-sheet.js';
import { openSettingsPage, setTab } from './views/nav.js';
import { openDailySheet, openFilterSheet } from './views/transactions.js';
import { openCatMenu, openFlowSheet, openRestCatsSheet } from './views/bi.js';
import { deleteTxDetail, openCheckSheet, openTransactionSheet, openTransferSheet, repeatTransaction } from './views/tx-form.js';
import { openBudgetPlanSheet, openCatsSheet, openLimitSheet } from './views/budget.js';
import { openCatNoticeSheet, openMonthAheadSheet, openTodoSheet } from './views/dashboard.js';
import {
  deleteKilapeEntry, deletePerson, openEntrySheet, openForgiveSheet, openLoanTermsSheet, openPerson, openPersonEditSheet, openPersonMenu, openRegisterSheet,
  openRemindSheet, openSettleSheet, openSupportSheet
} from './views/people.js';
import {
  deleteGoal, deletePot, openFutureMenu, openGoal, openGoalSaveSheet, openGoalSheet, openLinkPotSheet, openPot, openPotGoalSheet,
  openPotMoveEditSheet, openPotMoveSheet, openPotSheet, setPotGoal
} from './views/savings.js';
import { catList } from './core/finance-selectors.js';
import { loadState } from './core/state.js';
import { subKey } from './core/ledger.js';
import { confirmDeleteAccount, openAccountsSheet, openAccountSheet, openAdjustInfoSheet } from './views/accounts.js';
import { openLinkSheet, openRecurringFormSheet, openSettleOccurrenceSheet } from './views/recurring.js';
import { openAllRulesSheet, openBalanceSheet, openNextSheet } from './views/bills.js';
import { candidateTx, unlinkTx } from './core/rec-match.js';
import { paidTx, paused, processRecurring, resumed, settleOccurrence, settlePlan, skipOccurrence, unsettleOccurrence } from './core/recurring.js';
import { suggestionStart, suggestions } from './core/rec-insights.js';

/* Tocar duas vezes nunca faz duas vezes: uma ação só volta a correr quando a anterior acabou (os formulários têm a
   mesma regra em ui/form.js). Se uma ação falhar a gravar, diz-se sempre. */
const running = new Set();
let lastMarked = 0; // quando se marcou (ou desmarcou) a última recorrente

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  // Manter premido (ui/hold.js): um toque rápido não apaga; só o clique depois de segurar (ou do teclado).
  if (t.matches('[data-hold]') && !holdOk(t, e)) return;
  const key = JSON.stringify(t.dataset);
  if (running.has(key)) { e.preventDefault(); return; }
  running.add(key);
  try { await saving(() => runAction(e, t)); } finally { running.delete(key); }
});

async function runAction(e, t) {
  const action = t.dataset.action;

  // `data-now`: vem de um número deste mês (Início), e o ecrã abre nesse mês, sem filtros antigos.
  if (action === 'nav') { e.preventDefault(); setTab(t.dataset.tab, t.dataset.now ? thisMonthView() : {}); return; }
  if (action === 'nav-more') { e.preventDefault(); closeSheet(); setTab(t.dataset.tab, t.dataset.now ? thisMonthView() : {}); return; }
  if (action === 'close-sheet') { closeSheet(); return; }
  // Botões dentro de uma folha que levam a outro sítio (ex.: "O que tens de tratar"): fecham-na primeiro.
  if (t.hasAttribute('data-close-sheet') && qs('#sheetOverlay')) closeSheet();

  if (action === 'cat-notice') { openCatNoticeSheet(); return; }
  if (action === 'cat-notice-ok') { await DB.delete('settings', 'catNotice'); await loadState(); render(); return; }
  if (action === 'open-tx-sheet') {
    const tx = t.dataset.id ? STATE.transactions.find((x) => x.id === t.dataset.id) : null;
    if (tx && tx.kind === 'adjust') openAdjustInfoSheet(tx);
    else if (tx && tx.forgiveId) openEntrySheet(tx.forgiveId); // apoio de um kilape perdoado: edita-se pelo perdão
    else if (t.dataset.date) openTransactionSheet(null, null, { date: t.dataset.date }); // um movimento de antes (O que já passou)
    else openTransactionSheet(tx, null, t.dataset.account ? { accountId: t.dataset.account } : null);
    return;
  }
  if (action === 'delete-tx') {
    const tx = STATE.transactions.find((x) => x.id === t.dataset.id);
    const adj = tx && tx.kind === 'adjust';
    const hit = tx && !tx.offBook ? reconciledHits([{ accountId: tx.accountId, date: tx.date }]) : [];
    const before = hit.map((a) => ({ ...a })); // para desfazer: as contas voltam a estar conferidas
    const detail = (tx ? deleteTxDetail(tx) : '') + (adj ? '<span class="mv-del__after">O saldo da conta volta ao que o app calculava antes do acerto.</span>' : '')
      + reconciledNote(hit) + (tx ? '<span class="mv-del__undo">Depois de apagar, tens 5 segundos para desfazer.</span>' : '');
    if (await askConfirm(adj ? 'Apagar este acerto?' : 'Apagar este movimento?', 'Apagar', true, detail)) {
      await DB.batch([...uncheckOps(hit), ['delete', 'transactions', t.dataset.id]]);
      await loadState();
      closeSheet();
      if (t.dataset.from === 'accounts') openAccountsSheet();
      render();
      showToast(adj ? 'Acerto apagado' : 'Movimento apagado', 'ok', tx ? () => saving(async () => {
        await DB.batch([['put', 'transactions', tx], ...before.map((a) => ['put', 'accounts', a])]);
        await loadState();
        render();
      }) : null);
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
    setTab('transacoes', { txSearch: true, txQuery: t.dataset.q || '', txLimit: 80 });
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

  // O plano vive nas Análises: data-month diz de que mês (o de lá, ou o seguinte para planear à frente).
  if (action === 'budget-plan') { if (t.dataset.month) UI.budgetMonth = t.dataset.month; openBudgetPlanSheet(t.dataset.fill); return; }
  if (action === 'budget-cats') { if (t.dataset.month) UI.budgetMonth = t.dataset.month; openCatsSheet(); return; }
  // Uma categoria do plano: abre a página dela nas Análises (voltar = ‹ no topo), no mês que se está a ver.
  if (action === 'budget-cat') { UI.biCat = t.dataset.cat; UI.biProduct = null; render(); window.scrollTo(0, 0); return; }
  if (action === 'budget-cat-close') { UI.biCat = null; UI.biProduct = null; render(); window.scrollTo(0, 0); return; }


  // Início
  if (action === 'todo-all') { openTodoSheet(); return; }
  if (action === 'month-ahead') { openMonthAheadSheet(); return; }

  if (action === 'pay-occurrence') {
    // Depois de marcar uma, a lista sobe e a seguinte fica debaixo do dedo: um segundo toque rápido não a marca.
    if (Date.now() - lastMarked < 400) return;
    const { id, date } = t.dataset;
    const rule = STATE.recurring.find((r) => r.id === id);
    if (!rule) return;
    const paid = paidTx(id, date);
    if (paid) {
      // Só apaga o que a recorrente criou; um movimento que escreveste tu fica, desligado dela.
      const ops = paid.byRule ? await confirmReconciled([{ accountId: paid.accountId, date: paid.date }]) : [];
      if (!ops) return;
      const was = await unsettleOccurrence(id, date, ops);
      render();
      lastMarked = Date.now();
      showToast(paid.byRule ? 'Desmarcada: o movimento saiu.' : 'Desmarcada: o movimento fica.', 'info', () => saving(async () => {
        if (was) await DB.put('transactions', was);
        await loadState();
        render();
      }));
      return;
    }
    const settle = async () => {
      // O valor muda, ou a data já passou: confirma-se quanto e em que dia foi.
      if (rule.variable || date < todayISO()) { openSettleOccurrenceSheet(rule, date); return; }
      const ops = await confirmReconciled([{ ...settlePlan(rule, date), fresh: true }]);
      if (!ops) return;
      await settleOccurrence(id, date, 0, ops);
      render();
      lastMarked = Date.now();
      showToast(`${rule.type === 'income' ? 'Recebido' : 'Pago'}: ${rule.description || rule.category}.`, 'ok', () => saving(async () => {
        await unsettleOccurrence(id, date);
        render();
      }));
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
  if (action === 'rec-skip') {
    const { id, date } = t.dataset;
    const skip = t.dataset.undo !== '1';
    await skipOccurrence(id, date, skip);
    render();
    if (!skip) { showToast('Voltou a contar'); return; }
    showToast('Esta vez não conta.', 'ok', () => saving(async () => { await skipOccurrence(id, date, false); render(); }));
    return;
  }
  if (action === 'rec-use-amount' || action === 'rec-toggle') {
    const rule = STATE.recurring.find((r) => r.id === t.dataset.id);
    if (!rule) return;
    const next = action === 'rec-use-amount' ? { ...rule, amount: Number(t.dataset.amount) } : rule.active === false ? resumed(rule) : paused(rule);
    await DB.put('recurring', next);
    await loadState();
    if (action === 'rec-toggle' && next.active) await processRecurring();
    render();
    showToast(action === 'rec-toggle' ? (next.active ? 'Retomada' : 'Pausada: deixa de aparecer nos meses') : `Daqui para a frente: ${formatKz(next.amount)}`);
    return;
  }

  // Pessoas: kilapes e apoio
  if (action === 'pp-register') { openRegisterSheet({ kind: t.dataset.kind, personId: t.dataset.personId }); return; }
  if (action === 'open-person') { openPerson(t.dataset.id); return; }
  if (action === 'pp-settle') { openSettleSheet(t.dataset.id, t.dataset.kind); return; }
  if (action === 'pp-forgive') { openForgiveSheet(t.dataset.id); return; }
  if (action === 'pp-remind') { openRemindSheet(t.dataset.id, 'remind'); return; }
  if (action === 'pp-statement') { openRemindSheet(t.dataset.id, 'statement'); return; }
  if (action === 'loan-terms') { openLoanTermsSheet(t.dataset.id); return; }
  if (action === 'edit-kilape-entry') { openEntrySheet(t.dataset.id); return; }
  if (action === 'delete-kilape-entry') { await deleteKilapeEntry(t.dataset.id); return; }
  if (action === 'pp-new-person') { openPersonEditSheet(); return; }
  if (action === 'pp-menu') { openPersonMenu(t.dataset.id); return; }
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
  if (action === 'sv-menu') { openFutureMenu(t.dataset.kind, t.dataset.id); return; }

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
    if (await confirmDeleteAccount(STATE.accounts.find((a) => a.id === id))) {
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
    const before = hit.map((a) => ({ ...a }));
    if (await askConfirm('Apagar esta transferência?', 'Apagar', true, 'Os saldos das duas contas voltam ao que eram.' + reconciledNote(hit)
      + (tr ? '<span class="mv-del__undo">Depois de apagar, tens 5 segundos para desfazer.</span>' : ''))) {
      await DB.batch([...uncheckOps(hit), ['delete', 'transfers', t.dataset.id]]);
      await loadState();
      closeSheet();
      if (t.dataset.from === 'accounts') openAccountsSheet();
      render();
      showToast('Transferência apagada', 'ok', tr ? () => saving(async () => {
        await DB.batch([['put', 'transfers', tr], ...before.map((a) => ['put', 'accounts', a])]);
        await loadState();
        render();
      }) : null);
    }
    return;
  }

  if (action === 'open-recurring-form') {
    openRecurringFormSheet(t.dataset.id ? STATE.recurring.find((r) => r.id === t.dataset.id) : null);
    return;
  }
  if (action === 'delete-recurring') {
    if (await askConfirm('Apagar esta recorrente?', 'Apagar', true, 'Os movimentos que já registaste ficam, como contas fixas. Só deixa de aparecer nos próximos meses.')) {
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
  if (action === 'bi-cat-close') { if (UI.biProduct) UI.biProduct = null; else UI.biCat = null; render(); window.scrollTo(0, 0); return; }
  if (action === 'bi-product') { UI.biProduct = t.dataset.key; render(); window.scrollTo(0, 0); return; }
  if (action === 'bi-cat-tx') {
    const cat = t.dataset.cat, month = t.dataset.month;
    // Uma categoria como "Outros" existe nas saídas e nas entradas: aqui contam só as saídas.
    const both = catList('income').some((c) => c.name === cat);
    setTab('transacoes', {
      txAccount: null, txMonth: month,
      txFilter: { ...emptyFilter(), types: both ? ['expense'] : [], cats: [cat], subs: t.dataset.sub !== undefined ? [subKey(cat, t.dataset.sub)] : [] }
    });
    return;
  }
  if (action === 'bi-cat-plan') { openLimitSheet(t.dataset.cat); return; } // o limite da categoria (o antigo Orçamento)
  if (action === 'bi-cat-menu') { openCatMenu(t.dataset.cat); return; }
  if (action === 'bi-cats-more') { openRestCatsSheet(t.dataset.month); return; }

  if (action === 'open-categories-sheet') { openCategoriesSheet(); return; }
  if (action === 'open-category-sheet') {
    const cat = t.dataset.id ? STATE.categories.find((c) => c.id === t.dataset.id) : null;
    openCategorySheet(cat, t.dataset.type, { from: t.dataset.from });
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
  if (action === 'set-page') { openSettingsPage(t.dataset.page); return; } // Ajustes › Aparência, O teu Início, Os teus dados
  if (action === 'set-theme') { setThemePref(t.dataset.theme); closeSheet(); render(); return; }

  if (action === 'export-data') { await exportData(); return; }
  if (action === 'trigger-import') { qs('#importInput').click(); return; }
  if (action === 'wipe-data') { await wipeAllData(); return; }
  if (action === 'install-app') { closeSheet(); openInstall(); return; }
  if (action === 'install-later') { installLater(); render(); return; }

  // Registar o que já passou: liga (o saldo de ontem fica fixo) ou termina (a âncora passa a saldo inicial).
  if (action === 'past-start') {
    await DB.batch(startPastOps());
    await loadState();
    render();
    showToast('Regista o que já passou: o saldo de hoje não muda');
    return;
  }
  if (action === 'past-end') {
    const { n } = pastSummary();
    if (n && !(await askConfirm('Já registaste tudo o que passou?', 'Sim, terminar', false, 'Daqui para a frente, um movimento com data de antes muda o saldo de hoje, como em qualquer conta.'))) return;
    await DB.batch(endPastOps());
    await loadState();
    render();
    showToast(n ? 'Feito: o passado está registado' : 'Começas a partir de hoje');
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
    const file = e.target.files[0];
    saving(() => importDataFromFile(file));
    e.target.value = ''; // para o mesmo ficheiro poder ser escolhido outra vez
  }
});
