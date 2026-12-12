/* =========================================================
   core/state.js — Estado global da app (STATE dos dados persistidos, UI do estado de interface) e o carregamento inicial a partir do IndexedDB.
   ========================================================= */

import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from './constants.js';
import { currentMonthKey } from './format.js';

/* ----------------------- Estado global ----------------------- */
export let STATE = { transactions: [], budgetPlans: [], goals: [], savings: [], savingMoves: [], categories: [], security: null, kilapes: [], people: [], accounts: [], transfers: [], recurring: [], backup: null, profile: { name: '', photo: null } };

export let UI = {
  tab: 'dashboard',
  txMonth: currentMonthKey(),
  txType: 'all',
  txQuery: '',
  txCategory: 'all',
  budgetMonth: currentMonthKey(),
  billsMonth: currentMonthKey(),
  biSection: 'mes',
  biCatMonth: currentMonthKey(),
  biRangeMonths: 6,
  kilapePerson: null,
  kilapesShowSettled: false,
  potId: null,
  goalId: null,
  futureView: 'metas',
  themePref: 'system',
  themeResolved: 'dark'
};

/* ----------------------- Carregamento inicial ----------------------- */
export async function loadState() {
  const [transactions, budgetPlans, goals, savings, savingMoves, categories, security, kilapes, people, profile, accounts, transfers, recurring] = await Promise.all([
    DB.getAll('transactions'), DB.getAll('budgetPlans'), DB.getAll('goals'), DB.getAll('savings'), DB.getAll('savingMoves'),
    DB.getAll('categories'), DB.get('settings', 'security'), DB.getAll('kilapes'), DB.getAll('people'),
    DB.get('settings', 'profile'), DB.getAll('accounts'), DB.getAll('transfers'), DB.getAll('recurring')
  ]);
  STATE.transactions = transactions.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  STATE.budgetPlans = budgetPlans.sort((a, b) => a.month.localeCompare(b.month));
  STATE.goals = goals.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  STATE.savings = savings.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  STATE.savingMoves = savingMoves;
  STATE.categories = categories;
  STATE.security = security || null;
  STATE.kilapes = kilapes;
  STATE.people = people.sort((a, b) => a.name.localeCompare(b.name));
  STATE.profile = profile || { name: '', photo: null };
  STATE.accounts = accounts;
  STATE.transfers = transfers.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  STATE.recurring = recurring;
  STATE.backup = (await DB.get('settings', 'backup')) || null;

  if (STATE.categories.length === 0) {
    const seeds = [
      ...DEFAULT_EXPENSE_CATS.map((c) => ({ id: DB.uid(), name: c.name, type: 'expense', color: c.color })),
      ...DEFAULT_INCOME_CATS.map((c) => ({ id: DB.uid(), name: c.name, type: 'income', color: c.color }))
    ];
    for (const s of seeds) await DB.put('categories', s);
    STATE.categories = seeds;
  }

  await ensureAccounts();
}

/** Garante que existe pelo menos uma conta (primeira utilização). */
async function ensureAccounts() {
  if (STATE.accounts.length > 0) return;
  const rec = { id: DB.uid(), name: 'Carteira', type: 'cash', openingBalance: 0, color: 'c6' };
  await DB.put('accounts', rec);
  STATE.accounts = [rec];
}
