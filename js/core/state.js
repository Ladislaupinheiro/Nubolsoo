/* =========================================================
   core/state.js — Estado global da app (STATE dos dados persistidos, UI do estado de interface) e o carregamento inicial a partir do IndexedDB.
   ========================================================= */

import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from './constants.js';
import { currentMonthKey } from './format.js';

/* ----------------------- Estado global ----------------------- */
export let STATE = { transactions: [], budgets: {}, goals: [], investments: [], categories: [], security: null, debts: [], debtPayments: [], people: [], accounts: [], transfers: [], recurring: [], backup: null, profile: { name: '', photo: null } };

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
  themePref: 'system',
  themeResolved: 'dark'
};

/* ----------------------- Carregamento inicial ----------------------- */
export async function loadState() {
  const [transactions, budgetsArr, goals, investments, categories, security, debts, debtPayments, people, profile, accounts, transfers, recurring] = await Promise.all([
    DB.getAll('transactions'), DB.getAll('budgets'), DB.getAll('goals'), DB.getAll('investments'),
    DB.getAll('categories'), DB.get('settings', 'security'), DB.getAll('debts'), DB.getAll('debtPayments'), DB.getAll('people'),
    DB.get('settings', 'profile'), DB.getAll('accounts'), DB.getAll('transfers'), DB.getAll('recurring')
  ]);
  STATE.transactions = transactions.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  STATE.budgets = {};
  budgetsArr.forEach((b) => { STATE.budgets[b.category] = b.limit; });
  STATE.goals = goals;
  STATE.investments = investments;
  STATE.categories = categories;
  STATE.security = security || null;
  STATE.debts = debts.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  STATE.debtPayments = debtPayments;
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
  const rec = { id: DB.uid(), name: 'Carteira', type: 'cash', openingBalance: 0, color: '#2f9e6f' };
  await DB.put('accounts', rec);
  STATE.accounts = [rec];
}
