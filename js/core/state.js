/* =========================================================
   core/state.js — Estado global da app (STATE dos dados persistidos, UI do estado de interface) e o carregamento inicial a partir do IndexedDB.
   ========================================================= */

import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from './constants.js';
import { currentMonthKey, daysInMonth, shiftMonth } from './format.js';

/* ----------------------- Estado global ----------------------- */
export let STATE = { transactions: [], budgets: {}, goals: [], bills: [], investments: [], categories: [], security: null, debts: [], debtPayments: [], people: [], accounts: [], transfers: [], recurring: [], backup: null, profile: { name: '', photo: null } };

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
  const [transactions, budgetsArr, goals, bills, investments, categories, security, debts, debtPayments, people, profile, accounts, transfers, recurring] = await Promise.all([
    DB.getAll('transactions'), DB.getAll('budgets'), DB.getAll('goals'), DB.getAll('bills'), DB.getAll('investments'),
    DB.getAll('categories'), DB.get('settings', 'security'), DB.getAll('debts'), DB.getAll('debtPayments'), DB.getAll('people'),
    DB.get('settings', 'profile'), DB.getAll('accounts'), DB.getAll('transfers'), DB.getAll('recurring')
  ]);
  STATE.transactions = transactions.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  STATE.budgets = {};
  budgetsArr.forEach((b) => { STATE.budgets[b.category] = b.limit; });
  STATE.goals = goals;
  STATE.bills = bills.sort((a, b) => a.dueDay - b.dueDay);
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

  // Migrações não-destrutivas (idempotentes): garantem contas e convertem contas fixas antigas em recorrentes.
  await ensureAccounts();
  await migrateBills();
}

/** Migração não-destrutiva (contas): garante ≥1 conta e associa lançamentos antigos à primeira. */
export async function ensureAccounts() {
  if (STATE.accounts.length === 0) {
    const rec = { id: DB.uid(), name: 'Carteira', type: 'cash', openingBalance: 0, color: '#2f9e6f' };
    await DB.put('accounts', rec);
    STATE.accounts = [rec];
  }
  const def = STATE.accounts[0].id;
  for (const t of STATE.transactions.filter((x) => !x.accountId)) {
    t.accountId = def;
    await DB.put('transactions', t);
  }
}

/**
 * Migração (contas fixas → recorrentes): cada conta antiga vira uma regra mensal "eu confirmo" (autoPost:false)
 * e os movimentos que ela gerou passam a apontar para a regra. Idempotente: corre sempre que existirem
 * contas antigas (também após importar um backup antigo) e apaga-as no fim.
 */
export async function migrateBills() {
  if (!STATE.bills.length) return;
  const pad = (n) => String(n).padStart(2, '0');
  const accId = STATE.accounts[0].id;
  for (const b of STATE.bills) {
    const day = Math.min(Math.max(b.dueDay || 1, 1), 31);
    const paid = [...(b.paidMonths || [])].sort();
    let key = paid[0] && paid[0] < currentMonthKey() ? paid[0] : currentMonthKey();
    for (let i = 0; i < 3 && daysInMonth(key) < day; i++) key = shiftMonth(key, -1); // mês onde o dia existe
    const rule = {
      id: b.id, type: 'expense', category: b.category || 'Outros', amount: b.amount, description: b.name,
      frequency: 'monthly', accountId: accId, startDate: `${key}-${pad(day)}`, endDate: null,
      active: true, autoPost: false, nextIndex: 0, paidMonths: b.paidMonths || []
    };
    await DB.put('recurring', rule);
    STATE.recurring.push(rule);
    for (const t of STATE.transactions.filter((x) => x.billId === b.id)) {
      t.recurringId = b.id;
      t.recurringDate = `${t.billMonth}-${pad(Math.min(day, daysInMonth(t.billMonth)))}`;
      delete t.billId; delete t.billMonth;
      await DB.put('transactions', t);
    }
    await DB.delete('bills', b.id);
  }
  STATE.bills = [];
}
